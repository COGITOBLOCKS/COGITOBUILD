// Checks the signatures of incoming blocks on other threads, so a follower uses all its cores.
//
// The threads only say "valid". Anything else (a bad signature, a thread that failed, one that does not
// answer) is left to applyBlock, which checks it itself and has the last word.
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Block, Chain, SignatureJob } from '../core/chain.ts';
import { nativeStatus, SPKI_HEAD } from '../core/native-mldsa.ts';

const CHECKER = `
const { parentPort, workerData: { heads, noble } } = require('node:worker_threads');
const { createPublicKey, verify } = require('node:crypto');
const ready = heads ? null : import(noble);
parentPort.on('message', async ({ id, jobs }) => {
  const lib = await ready;
  const valid = jobs.map((j) => {
    try {
      if (lib) return lib[j.alg === 'ML-DSA-87' ? 'ml_dsa87' : 'ml_dsa65'].verify(j.sig, j.msg, j.publicKey);
      const key = createPublicKey({ key: Buffer.concat([Buffer.from(heads[j.alg], 'hex'), j.publicKey]), format: 'der', type: 'spki' });
      return verify(null, j.msg, key, j.sig);
    } catch {
      return false;
    }
  });
  parentPort.postMessage({ id, valid });
});`;

interface Thread {
  worker: Worker;
  busy: Map<number, (valid: boolean[] | null) => void>;
}

/** Fewer than this are quicker to check here than to send away. */
const WORTH_IT = 8;
const PER_MESSAGE = 32;

export class SignatureWorkers {
  private readonly threads: Thread[] = [];
  private readonly count: number;
  private readonly patienceMs: number;
  private nextId = 0;

  constructor(count = Math.min(8, availableParallelism()), patienceMs = 60_000) {
    this.count = count < 2 ? 0 : count;
    this.patienceMs = patienceMs;
  }

  /** Check what can be checked ahead in these blocks and tell the chain. Never throws. Returns how many were valid. */
  async check(chain: Chain, blocks: Block[]): Promise<number> {
    const jobs = this.count ? chain.signaturesIn(blocks) : [];
    if (jobs.length < WORTH_IT) return 0;
    this.start();
    const parts: SignatureJob[][] = [];
    for (let i = 0; i < jobs.length; i += PER_MESSAGE) parts.push(jobs.slice(i, i + PER_MESSAGE));
    let valid = 0;
    const next = async (thread: Thread) => {
      for (let part = parts.shift(); part; part = parts.shift()) {
        const answers = await this.ask(thread, part);
        if (!answers) return; // this thread is gone; the others go on
        for (const [i, ok] of answers.entries()) if (ok === true && part[i]) {
          chain.noteChecked(part[i]);
          valid++;
        }
      }
    };
    await Promise.all(this.threads.map(next));
    return valid;
  }

  close(): void {
    for (const t of [...this.threads]) this.drop(t);
  }

  /** null if the thread failed or took too long. It is then replaced for the next blocks. */
  private ask(thread: Thread, jobs: SignatureJob[]): Promise<boolean[] | null> {
    if (!this.threads.includes(thread)) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise((done) => {
      const finish = (valid: boolean[] | null) => {
        clearTimeout(timer);
        thread.busy.delete(id);
        done(valid);
      };
      const timer = setTimeout(() => this.drop(thread), this.patienceMs);
      thread.busy.set(id, finish);
      thread.worker.postMessage({ id, jobs: jobs.map(({ alg, publicKey, msg, sig }) => ({ alg, publicKey, msg, sig })) });
    });
  }

  private start(): void {
    while (this.threads.length < this.count) {
      const worker = new Worker(CHECKER, { eval: true, workerData: { heads: nativeStatus.enabled ? SPKI_HEAD : null, noble: import.meta.resolve('@noble/post-quantum/ml-dsa.js') } });
      const thread: Thread = { worker, busy: new Map() };
      worker.on('message', (m: { id: number; valid: boolean[] }) => thread.busy.get(m.id)?.(m.valid));
      worker.on('error', (e: Error) => console.error(`[sync] a signature thread stopped: ${e.message}`));
      worker.once('exit', () => this.drop(thread));
      worker.unref(); // after the listeners, which would keep the process running again
      this.threads.push(thread);
    }
  }

  private drop(thread: Thread): void {
    const i = this.threads.indexOf(thread);
    if (i >= 0) this.threads.splice(i, 1);
    for (const finish of [...thread.busy.values()]) finish(null);
    void thread.worker.terminate();
  }
}
