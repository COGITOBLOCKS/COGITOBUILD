// Falcon-1024 mining keys, made ahead of time on another thread.
//
// Making one takes about 0.4 s, and done here that would stop the node each time somebody signs up. A few
// are kept ready instead. take() gives null when none is, and the hub then hands out an ML-DSA-87 key.
import { Worker } from 'node:worker_threads';
import { falconKeyPair, type KeyPair } from '../core/crypto.ts';

const MAKER = `
const { parentPort, workerData } = require('node:worker_threads');
const { randomBytes } = require('node:crypto');
const hex = (b) => Buffer.from(b).toString('hex');
import(workerData).then(({ falcon1024padded: f }) => parentPort.on('message', () => {
  const k = f.keygen(new Uint8Array(randomBytes(48)));
  parentPort.postMessage({ publicKey: hex(k.publicKey), secretKey: hex(k.secretKey) });
}));`;

export class FalconKeys {
  private readonly ready: KeyPair[] = [];
  private readonly worker: Worker;
  private readonly keep: number;
  private asked = 0;
  private stopped = false;

  constructor(keep = 20) {
    this.keep = keep;
    this.worker = new Worker(MAKER, { eval: true, workerData: import.meta.resolve('@noble/post-quantum/falcon.js') });
    this.worker.unref();
    this.worker.on('message', (k: { publicKey: string; secretKey: string }) => {
      this.asked--;
      this.ready.push(falconKeyPair(k.publicKey, k.secretKey));
    });
    this.worker.on('error', (e: Error) => {
      this.stopped = true;
      console.error(`[hub] no more Falcon keys, new miners get ML-DSA-87: ${e.message}`);
    });
    this.fill();
  }

  get count(): number {
    return this.ready.length;
  }

  take(): KeyPair | null {
    const k = this.ready.shift() ?? null;
    this.fill();
    return k;
  }

  close(): Promise<number> {
    this.stopped = true;
    return this.worker.terminate();
  }

  private fill(): void {
    while (!this.stopped && this.ready.length + this.asked < this.keep) {
      this.asked++;
      this.worker.postMessage(1);
    }
  }
}
