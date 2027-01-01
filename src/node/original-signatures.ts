// The original signatures of transactions folded into Dovetail proofs, kept for a while (PARAMS.dovetail.keepOriginalSignaturesMs)
// so that each one can still be checked on its own while Dovetail is unaudited. One small file per block; old ones are deleted.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface OriginalSignature {
  hash: string;
  signature: string;
}

export class OriginalSignatures {
  readonly dir: string;
  readonly keepMs: number;
  constructor(dir: string, keepMs: number) {
    this.dir = dir;
    this.keepMs = keepMs;
    mkdirSync(dir, { recursive: true });
  }

  private file(height: number): string {
    return join(this.dir, `${height}.json`);
  }

  save(height: number, timestamp: number, signatures: OriginalSignature[]): void {
    writeFileSync(this.file(height), JSON.stringify({ height, timestamp, signatures }));
  }

  /** The signatures of block `height`, while they are kept. */
  get(height: number, now = Date.now()): OriginalSignature[] | null {
    const f = this.file(height);
    if (!Number.isSafeInteger(height) || !existsSync(f)) return null;
    const saved = JSON.parse(readFileSync(f, 'utf8')) as { timestamp: number; signatures: OriginalSignature[] };
    return saved.timestamp >= now - this.keepMs ? saved.signatures : null;
  }

  /** Delete the files of blocks older than keepMs. Returns how many went. */
  prune(now = Date.now()): number {
    let gone = 0;
    for (const f of readdirSync(this.dir)) {
      const height = Number(/^(\d+)\.json$/.exec(f)?.[1]);
      if (!height) continue;
      try {
        const { timestamp } = JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as { timestamp: number };
        if (timestamp >= now - this.keepMs) continue;
      } catch {
        // unreadable: delete it
      }
      rmSync(join(this.dir, f), { force: true });
      gone++;
    }
    return gone;
  }
}
