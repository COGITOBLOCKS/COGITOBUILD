// Node policy (not consensus): per-client token buckets for write endpoints.
//
// Each client gets `burst` tokens that refill at `perMinute` tokens per minute. A request
// spends one token; with none left it is refused with the time until the next token.
// Changing these settings never changes which blocks are valid.

export interface RateLimitOptions {
  /** Sustained requests per minute per client. */
  perMinute: number;
  /** Requests a client can make at once before the sustained rate applies. */
  burst: number;
  /** Forget idle clients after this long, to bound memory. */
  idleMs?: number;
  /** Maximum clients tracked; the oldest are dropped beyond this. */
  maxClients?: number;
}

export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  private readonly idleMs: number;
  private readonly maxClients: number;

  constructor(private readonly opts: RateLimitOptions) {
    if (!(opts.perMinute > 0) || !(opts.burst >= 1)) throw new Error('rate limit needs perMinute > 0 and burst >= 1');
    this.idleMs = opts.idleMs ?? 10 * 60_000;
    this.maxClients = opts.maxClients ?? 50_000;
  }

  /** Spend one token for `key`. Returns 0 if allowed, else milliseconds until a token is available. */
  take(key: string, now = Date.now()): number {
    const rate = this.opts.perMinute / 60_000; // tokens per ms
    let b = this.buckets.get(key);
    if (b) {
      b.tokens = Math.min(this.opts.burst, b.tokens + (now - b.at) * rate);
      b.at = now;
      this.buckets.delete(key); // re-insert to keep Map order = least recently used first
    } else {
      b = { tokens: this.opts.burst, at: now };
    }
    this.buckets.set(key, b);
    if (this.buckets.size > this.maxClients) this.prune(now);
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return 0;
    }
    return Math.ceil((1 - b.tokens) / rate);
  }

  get size(): number {
    return this.buckets.size;
  }

  private prune(now: number) {
    for (const [k, b] of this.buckets) {
      if (this.buckets.size <= this.maxClients && now - b.at < this.idleMs) break;
      this.buckets.delete(k);
    }
  }
}

/** Reads a positive number from an environment variable, or returns the fallback. */
export function envNumber(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
