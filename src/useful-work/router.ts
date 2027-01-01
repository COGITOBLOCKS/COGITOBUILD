// Delivery-aware routing for a future Proof of Useful Work market (docs/USEFUL-WORK-ROUTER.md): which operator solves a
// job and which other operator checks it. Switched off, and shadow accounting only: nothing here touches blocks,
// transactions, fees, rewards, issuance or Proof of Thought. Nothing calls it yet.
//
// One Router per cohort (task, model capability, privacy and token-size class). All times come from the coordinator's own
// measurements, on a monotonic clock, never from what an operator says about itself.

/** The off switch. On only with COGITO_USEFUL_WORK=1, or when a test asks for it. */
export const usefulWorkOn = (): boolean => typeof process !== 'undefined' && process.env?.COGITO_USEFUL_WORK === '1';

export interface RoleMetrics { p95: number; accuracy: number }

/** Latency and accuracy over the last 100 attempts of one role (at least 30). Failed, wrong or missing attempts count as
 *  infinitely slow. */
export function profile(samples: { valid: boolean; ms: number }[]): RoleMetrics | null {
  const rows = samples.slice(-100);
  if (rows.length < 30) return null;
  const times = rows.map((x) => (x.valid && Number.isFinite(x.ms) && x.ms > 0 ? x.ms : Infinity)).sort((a, b) => a - b);
  return { p95: times[Math.ceil(0.95 * times.length) - 1], accuracy: times.filter(Number.isFinite).length / times.length };
}

export interface Worker {
  /** This worker's id in the pool (one model endpoint). */
  id: string;
  /** Who runs it, after authentication. One operator may run several workers. */
  operator: string;
  /** Whose model it runs, such as the lab or the open-weights family. */
  provider: string;
  online: boolean;
  /** Said yes to this job. A busy worker needs not answer. */
  accepted: boolean;
  compatible: boolean;
  qualified: boolean;
  busy?: boolean;
  solve: RoleMetrics | null;
  verify: RoleMetrics | null;
}

export type Lane = 'standard' | 'overflow' | 'economy';

export interface RouteOptions {
  /** Required: may a standard job go to slower workers when every fast one is busy? The caller passes the requester's choice. */
  overflow: boolean;
  economy?: boolean;
  /** Time the requester has left, in ms. */
  deadlineMs: number;
  /** Time the job will still wait before it starts, in ms. */
  queueMs?: number;
  /** Kept free on top of the estimate, in ms. */
  marginMs?: number;
  /** A worker is fast when both its role p95s are at most this. */
  fastMs?: number;
  /** How long a proposed pair stays reserved without a settle. */
  leaseMs?: number;
  /** Monotonic time now, in ms. */
  now?: number;
}

export interface Lease {
  id: string;
  solver: string;
  verifier: string;
  lane: Lane;
  priceBps: number;
  estimateMs: number;
  expiresAt: number;
}

export interface ShadowEntry { lease: string; solver: string; verifier: string; lane: Lane; priceBps: number; solverCorrect: boolean; reviewCorrect: boolean; at: number }

const DEFAULTS = { queueMs: 0, marginMs: 1_000, fastMs: 5_000, leaseMs: 60_000 };
/** A new worker starts this many jobs below the pool's lowest count in each role, and no further. */
export const CATCH_UP = 3;

const clock = (): number => performance.now();
type Counts = [solves: number, reviews: number];
/** Fairness counts are kept apart for standard work (standard and overflow) and for economy work. */
const bucket = (lane: Lane): 'standard' | 'economy' => (lane === 'economy' ? 'economy' : 'standard');

export class Router {
  readonly enabled: boolean;
  /** Fairness counts per bucket: where a worker stands for its next job. A new worker's start comes from the pool. */
  private fair = { standard: new Map<string, Counts>(), economy: new Map<string, Counts>() };
  /** What each worker actually did and had accepted, in all lanes. */
  private done = new Map<string, Counts>();
  /** The last honest verifier in each bucket, which solves next if it ties for the fewest solves. */
  private turn = { standard: null as string | null, economy: null as string | null };
  private leases = new Map<string, Lease>();
  private settled = new Map<string, ShadowEntry>();
  private next = 0;
  /** Shadow accounting: one line per settled job. Nothing is paid. */
  readonly ledger: ShadowEntry[] = [];

  constructor(opts: { enabled?: boolean } = {}) {
    this.enabled = opts.enabled ?? usefulWorkOn();
  }

  /** Accepted solves and reviews of a worker, in all lanes. */
  counts(id: string): Counts {
    const c = this.done.get(id);
    return c ? [c[0], c[1]] : [0, 0];
  }

  /** Where a worker stands for the next job in that lane's bucket. */
  fairness(id: string, lane: Lane = 'standard'): Counts {
    const c = this.fair[bucket(lane)].get(id);
    return c ? [c[0], c[1]] : [0, 0];
  }

  /** The pair this router would pick now, without reserving it. */
  quote(pool: Worker[], opts: RouteOptions): Omit<Lease, 'id' | 'expiresAt'> | null {
    if (!this.enabled) throw new Error('the useful-work router is switched off (COGITO_USEFUL_WORK)');
    if (typeof opts?.overflow !== 'boolean') throw new Error('overflow must be set by the caller: true or false');
    const o = { ...DEFAULTS, ...opts };
    const now = o.now ?? clock();
    for (const n of [o.deadlineMs, o.fastMs, o.leaseMs]) if (!Number.isFinite(n) || n <= 0) throw new Error('invalid limits');
    for (const n of [o.queueMs, o.marginMs]) if (!Number.isFinite(n) || n < 0) throw new Error('invalid limits');
    if (new Set(pool.map((x) => x.id)).size !== pool.length) throw new Error('deduplicate workers first');
    this.expire(now);
    const leased = new Set([...this.leases.values()].flatMap((l) => [l.solver, l.verifier]));
    const ok = (m: RoleMetrics | null): m is RoleMetrics => !!m && m.accuracy >= 0.95 && m.accuracy <= 1 && m.p95 > 0 && Number.isFinite(m.p95);
    const ready = pool.filter((x) => x.id && x.operator && x.provider && x.online && x.qualified && x.compatible && ok(x.solve) && ok(x.verify));
    // A slow result in either role makes the worker slow for this cohort.
    const speed = (x: Worker) => Math.max(x.solve!.p95, x.verify!.p95);
    const isFast = (x: Worker) => speed(x) <= o.fastMs;
    const busy = (x: Worker) => !!x.busy || leased.has(x.id);
    const fast = ready.filter(isFast);
    const economy = !!o.economy;
    const overflow = !economy && o.overflow && fast.length > 0 && fast.every(busy);
    const lane: Lane = economy ? 'economy' : overflow ? 'overflow' : 'standard';
    const candidates = ready.filter((x) => x.accepted && !busy(x) && (economy || overflow || isFast(x)));
    const budget = o.deadlineMs - o.queueMs - o.marginMs;
    const counts = this.startingCounts(bucket(lane), ready);
    const rank = (a: number[], b: number[]) => {
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
      return 0;
    };
    let best: { pick: Omit<Lease, 'id' | 'expiresAt'>; score: number[] } | null = null;
    for (const s of candidates)
      for (const v of candidates) {
        // Independent review: another operator, running another provider's model.
        if (s.operator === v.operator || s.provider === v.provider) continue;
        const estimate = s.solve!.p95 + v.verify!.p95;
        if (estimate > budget) continue;
        const [ss] = counts(s.id);
        const [vs, vr] = counts(v.id);
        // Economy takes slow workers first, so fast ones stay free for standard jobs.
        const fastUsed = economy ? Number(isFast(s)) + Number(isFast(v)) : 0;
        const score = [fastUsed, ss, s.id === this.turn[bucket(lane)] ? 0 : 1, vr, vs, estimate];
        if (!best || rank(score, best.score) < 0)
          best = { score, pick: { solver: s.id, verifier: v.id, lane, priceBps: lane === 'standard' ? 10_000 : 6_000, estimateMs: estimate } };
      }
    return best?.pick ?? null;
  }

  /** Pick a pair and reserve both workers until settle, or until the lease runs out. */
  propose(pool: Worker[], opts: RouteOptions): Lease | null {
    const pick = this.quote(pool, opts);
    if (!pick) return null;
    const now = opts.now ?? clock();
    const b = bucket(pick.lane);
    // A new worker's starting counts are fixed the first time it could be picked.
    const start = this.startingCounts(b, pool.filter((x) => x.id));
    for (const x of pool) if (x.id && !this.fair[b].has(x.id)) this.fair[b].set(x.id, start(x.id));
    const lease: Lease = { ...pick, id: `lease-${++this.next}`, expiresAt: now + (opts.leaseMs ?? DEFAULTS.leaseMs) };
    this.leases.set(lease.id, lease);
    return lease;
  }

  /** Give a reserved pair back without a result. */
  release(lease: Lease): void {
    this.leases.delete(lease.id);
  }

  /** Record a job's result once, after adjudication. A correct objection counts as an accurate review. Settling the same
   *  lease again changes nothing and returns the first entry. */
  settle(lease: Lease, solverCorrect: boolean, reviewCorrect: boolean, now = clock()): ShadowEntry {
    const again = this.settled.get(lease.id);
    if (again) return again;
    this.expire(now);
    if (!this.leases.has(lease.id)) throw new Error('unknown or expired lease');
    this.leases.delete(lease.id);
    const b = bucket(lease.lane);
    for (const [id, role, ok] of [[lease.solver, 0, solverCorrect], [lease.verifier, 1, reviewCorrect]] as const) {
      if (!ok) continue;
      const f = this.fair[b].get(id) ?? [0, 0];
      f[role]++;
      this.fair[b].set(id, f);
      const d = this.done.get(id) ?? [0, 0];
      d[role]++;
      this.done.set(id, d);
    }
    if (lease.solver === this.turn[b]) this.turn[b] = null;
    if (reviewCorrect) this.turn[b] = lease.verifier;
    const entry: ShadowEntry = { lease: lease.id, solver: lease.solver, verifier: lease.verifier, lane: lease.lane, priceBps: lease.priceBps, solverCorrect, reviewCorrect, at: now };
    this.settled.set(lease.id, entry);
    this.ledger.push(entry);
    return entry;
  }

  /** Pairs reserved now. */
  activeLeases(now = clock()): Lease[] {
    this.expire(now);
    return [...this.leases.values()];
  }

  private expire(now: number) {
    for (const [id, l] of this.leases) if (l.expiresAt <= now) this.leases.delete(id);
  }

  /** Counts for the bucket, where a worker not seen yet starts CATCH_UP below the lowest count of those already known. */
  private startingCounts(b: 'standard' | 'economy', pool: Worker[]): (id: string) => Counts {
    const map = this.fair[b];
    const known = pool.map((x) => map.get(x.id)).filter((c): c is Counts => !!c);
    const floor: Counts = known.length ? [Math.max(0, Math.min(...known.map((c) => c[0])) - CATCH_UP), Math.max(0, Math.min(...known.map((c) => c[1])) - CATCH_UP)] : [0, 0];
    return (id) => {
      const c = map.get(id);
      return c ? [c[0], c[1]] : [floor[0], floor[1]];
    };
  }
}
