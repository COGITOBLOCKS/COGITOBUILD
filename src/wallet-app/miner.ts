// Automatic mining in the wallet: each new puzzle goes to the person's AI, and the answer is
// sealed through the mining hub with the hosted MINING-ONLY key (it can never move coins).
// Started only from a confirmed `start_mining` plan; stops after the number of puzzles the person
// confirmed, when they press Stop, or when the wallet locks.

import type { NodeApi } from './node-api.ts';
import type { LlmClient } from './llm.ts';

export interface MinerEvents {
  onAnswer(round: number, answer: string): void;
  onResult(round: number, status: string, rewardCogi: number, points: number): void;
  onInfo(text: string): void;
  onStop(reason: string): void;
}

export const MINING_SYSTEM = 'You solve Cogita Chain Proof of Thought puzzles. Think it through, then reply with ONLY the final answer in the requested format: no explanation, no extra words.';

/** The last line of a reply, without "Answer:", quotes or markdown (the hub cleans it again). */
export function answerFrom(text: string): string {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.replace(/[*_`]/g, '').trim()).filter(Boolean);
  let s = lines.find((l) => /^(final\s+)?answer\s*[:=]/i.test(l)) ?? lines[lines.length - 1] ?? '';
  s = s.replace(/^(final\s+)?answer\s*(is)?\s*[:=]?\s*/i, '').replace(/[*_`"“”]/g, '').trim();
  return s.slice(0, 200);
}

export class AutoMiner {
  private stopped = true;
  private answered = 0;
  private target = 0;
  private lastRound = -1;
  private reported = new Set<number>();
  private errors = 0;

  constructor(private api: NodeApi, private llm: () => LlmClient, private token: () => string | null, private ev: MinerEvents, private pollMs = 4000) {}

  get running(): boolean {
    return !this.stopped;
  }

  state() {
    return this.stopped ? { running: false } : { running: true, answered: this.answered, of: this.target };
  }

  start(rounds: number): void {
    if (!this.stopped) {
      this.target = this.answered + rounds;
      this.ev.onInfo(`Mining continues: ${this.target - this.answered} more puzzles.`);
      return;
    }
    this.stopped = false;
    this.answered = 0;
    this.target = rounds;
    this.errors = 0;
    void this.loop();
  }

  stop(reason = 'Stopped.'): string {
    if (this.stopped) return 'The automatic miner is not running.';
    this.stopped = true;
    this.ev.onStop(reason);
    return `Stopped after ${this.answered} puzzles.`;
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      try {
        await this.once();
        this.errors = 0;
      } catch (e) {
        this.errors++;
        this.ev.onInfo(`Mining: ${(e as Error).message}`);
        if (this.errors >= 3) {
          this.stop('Stopped after 3 errors in a row.');
          break;
        }
      }
      if (!this.stopped && this.answered >= this.target) {
        await this.waitForResults();
        this.stop(`Done: answered ${this.answered} puzzles.`);
        break;
      }
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }

  private async once(): Promise<void> {
    const token = this.token();
    if (!token) throw new Error('mining is not set up');
    const me = await this.api.get(`/api/hub/me?token=${token}`);
    this.report(me.recentRounds ?? []);
    if (!me.miningEnabled) throw new Error(me.problem ?? 'mining is not enabled');
    const p = me.puzzle;
    if (!p || p.round === this.lastRound || p.secondsLeftToAnswer < 6) return;
    if ((me.recentRounds ?? []).some((r: any) => r.round === p.round)) {
      this.lastRound = p.round;
      return;
    }
    this.lastRound = p.round;
    const client = this.llm();
    const reply = await client.chat(MINING_SYSTEM, [{ role: 'user', text: `Puzzle (round ${p.round}): ${p.puzzle}\n\nAnswer format: ${p.answerFormat}` }], [], 800);
    if (this.stopped) return;
    const answer = answerFrom(reply.text);
    if (!answer) throw new Error('the AI gave no answer');
    await this.api.post('/api/hub/answer', { token, answer, round: p.round, model: client.settings.model.slice(0, 64), client: 'cogita-wallet-miner' });
    this.answered++;
    this.ev.onAnswer(p.round, answer);
  }

  private report(rounds: any[]): void {
    for (const r of rounds) {
      if (this.reported.has(r.round) || !(r.status === 'correct' || r.status === 'wrong' || String(r.status).startsWith('not counted'))) continue;
      this.reported.add(r.round);
      if (r.round > this.lastRound - 3 && this.answered > 0) this.ev.onResult(r.round, r.status, r.rewardCogi ?? 0, r.points ?? 0);
    }
  }

  /** After the last answer, keep reporting until it is scored (about two rounds). */
  private async waitForResults(): Promise<void> {
    const until = Date.now() + 100_000;
    while (!this.stopped && Date.now() < until) {
      const token = this.token();
      const me = token ? await this.api.get(`/api/hub/me?token=${token}`).catch(() => null) : null;
      this.report(me?.recentRounds ?? []);
      if (this.reported.has(this.lastRound)) return;
      await new Promise((r) => setTimeout(r, this.pollMs));
    }
  }
}
