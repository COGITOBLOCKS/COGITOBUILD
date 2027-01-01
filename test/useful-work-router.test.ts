// The useful-work router (src/useful-work/router.ts): the checks of the original prototype, ported, and one test for each
// fix made to it. Shadow accounting only; nothing here touches the chain.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CATCH_UP, profile, Router, type Lease, type Worker } from '../src/useful-work/router.ts';

const metrics = (ms: number) => profile(Array.from({ length: 100 }, () => ({ valid: true, ms })));
/** Each worker its own operator and model provider, unless given. */
const worker = (id: string, ms: number, extra: Partial<Worker> = {}): Worker => ({ id, operator: `op-${id}`, provider: `lab-${id}`, online: true, accepted: true, compatible: true, qualified: true, solve: metrics(ms), verify: metrics(ms), ...extra });
const pool = () => [worker('slow-first', 8500), worker('slow-second', 7000), worker('a', 1200), worker('b', 1500), worker('c', 2100)];
const on = () => new Router({ enabled: true });
const opts = { deadlineMs: 20_000, overflow: true };
let t = 0;
const tick = () => (t += 1_000);

test('off unless switched on', () => {
  assert.equal(new Router().enabled, process.env.COGITO_USEFUL_WORK === '1');
  assert.throws(() => new Router({ enabled: false }).quote(pool(), opts), /switched off/);
});

test('ported: 300 standard jobs rotate evenly over the fast workers, each verifier solving next', () => {
  const r = on();
  const p = pool();
  let previous: string | null = null;
  let handoffs = 0;
  for (let i = 0; i < 300; i++) {
    const x = r.propose(p, { ...opts, now: tick() })!;
    assert.ok(x && x.solver !== x.verifier && !x.solver.startsWith('slow') && !x.verifier.startsWith('slow'));
    if (x.solver === previous) handoffs++;
    previous = x.verifier;
    r.settle(x, true, true, tick());
  }
  for (const w of p.slice(2)) assert.deepEqual(r.counts(w.id), [100, 100]);
  assert.equal(handoffs, 299);
  assert.equal(r.ledger.length, 300);
});

test('ported: economy price, busy overflow, opt-out, deadlines, no self-checks, quality, two-worker rotation', () => {
  const r = on();
  const p = pool();
  const e = r.propose(p, { ...opts, economy: true, now: tick() })!;
  assert.ok(e.solver.startsWith('slow') && e.priceBps === 6000);
  r.settle(e, true, true, tick());
  assert.ok(!r.quote(p, opts)!.solver.startsWith('slow'));
  const busy = p.map((w, i) => ({ ...w, busy: i >= 2 }));
  assert.equal(r.quote(busy, opts)!.lane, 'overflow');
  assert.equal(r.quote(busy, { ...opts, overflow: false }), null);
  assert.equal(r.quote(busy, { deadlineMs: 5000, overflow: true }), null);
  assert.equal(r.quote(p.slice(0, 2), opts), null);
  assert.equal(r.quote(p.slice(0, 1), { ...opts, economy: true }), null);
  assert.equal(r.quote([p[0], p[2]], opts), null);
  assert.throws(() => r.quote([p[0], p[0]], opts), /deduplicate/);
  assert.equal(profile([]), null);
  const poor = profile(Array.from({ length: 100 }, (_, i) => ({ valid: i >= 10, ms: 10 })));
  assert.equal(r.quote([{ ...p[2], verify: poor }, p[3]], opts), null);
  const dual = on();
  for (let i = 0; i < 100; i++) dual.settle(dual.propose(p.slice(0, 2), { ...opts, economy: true, now: tick() })!, true, true, tick());
  assert.deepEqual(dual.counts('slow-first'), [50, 50]);
});

test('ported: busy workers need no yes, a missing yes is not busy, a slow solve counts despite fast checking', () => {
  const r = on();
  const p = pool();
  const busyNoAck = p.map((w, i) => (i >= 2 ? { ...w, busy: true, accepted: false } : w));
  assert.equal(r.quote(busyNoAck, opts)!.lane, 'overflow');
  busyNoAck[2] = { ...busyNoAck[2], busy: false };
  assert.equal(r.quote(busyNoAck, opts), null);
  assert.equal(r.quote(busyNoAck, { ...opts, economy: true })!.lane, 'economy');
  assert.equal(r.quote([{ ...p[2], solve: metrics(12000) }, p[3]], opts), null);
});

test('fix 1: a new worker starts near the pool\'s lowest counts, so it cannot take every job', () => {
  const r = on();
  const p = pool().slice(2);
  for (let i = 0; i < 60; i++) r.settle(r.propose(p, { ...opts, now: tick() })!, true, true, tick());
  const late = worker('late', 1000);
  const all = [...p, late];
  let lateJobs = 0;
  for (let i = 0; i < 30; i++) {
    const x = r.propose(all, { ...opts, now: tick() })!;
    if (x.solver === 'late') lateJobs++;
    r.settle(x, true, true, tick());
  }
  // It catches up by at most CATCH_UP jobs, then takes its even share: about a quarter of 30, not all of them.
  assert.ok(lateJobs <= CATCH_UP + Math.ceil(30 / 4) + 1, `late solved ${lateJobs} of 30`);
  assert.ok(lateJobs >= CATCH_UP, `late solved ${lateJobs} of 30`);
  assert.deepEqual(r.fairness('late'), [r.counts('late')[0] + 20 - CATCH_UP, r.counts('late')[1] + 20 - CATCH_UP]);
});

test('fix 2: solver and verifier differ by operator and by model provider, not only by id', () => {
  const r = on();
  const sameOperator = [worker('x1', 1000, { operator: 'acme' }), worker('x2', 1000, { operator: 'acme' })];
  assert.equal(r.quote(sameOperator, opts), null);
  const sameProvider = [worker('y1', 1000, { provider: 'lab' }), worker('y2', 1000, { provider: 'lab' })];
  assert.equal(r.quote(sameProvider, opts), null);
  const x = r.quote([...sameOperator, worker('z', 1000, { provider: 'other' })], opts)!;
  assert.ok(x.solver === 'z' || x.verifier === 'z');
  assert.equal(r.quote([worker('w', 1000, { operator: '' }), worker('v', 1000)], opts), null);
});

test('fix 3: the caller must say whether overflow is allowed', () => {
  const r = on();
  assert.throws(() => r.quote(pool(), { deadlineMs: 20_000 } as never), /overflow must be set/);
  assert.throws(() => r.propose(pool(), { deadlineMs: 20_000, overflow: 'yes' } as never), /overflow must be set/);
  assert.equal(r.activeLeases(tick()).length, 0);
});

test('fix 4: economy takes slow workers first; economy work never lowers a fast worker\'s place for standard jobs', () => {
  const r = on();
  const p = [worker('slow1', 8000), worker('slow2', 9000), worker('f1', 1000), worker('f2', 1100), worker('f3', 1200)];
  // Slow workers first, even after they did many economy jobs.
  for (let i = 0; i < 20; i++) {
    const x = r.propose(p, { ...opts, economy: true, now: tick() })!;
    assert.ok(x.solver.startsWith('slow') && x.verifier.startsWith('slow'));
    r.settle(x, true, true, tick());
  }
  // With the slow workers taken, economy uses a fast one, and that counts only in the economy bucket.
  const held = r.propose(p, { ...opts, economy: true, now: tick() })!;
  const fastJob = r.propose(p, { ...opts, economy: true, now: tick() })!;
  assert.ok(fastJob.solver.startsWith('f') && fastJob.verifier.startsWith('f'));
  r.settle(fastJob, true, true, tick());
  r.release(held);
  assert.deepEqual(r.fairness(fastJob.solver, 'standard'), [0, 0]);
  assert.deepEqual(r.fairness(fastJob.solver, 'economy')[0] > 0, true);
  // The next standard job still treats that worker as equal to the other fast ones.
  const s = r.quote(p, opts)!;
  assert.equal(s.lane, 'standard');
  assert.equal(s.solver, 'f1');
});

test('fix 5: a proposed pair is reserved until settle or timeout', () => {
  const r = on();
  const p = pool().slice(2);
  const now = tick();
  const first = r.propose(p, { ...opts, now, leaseMs: 5_000 })!;
  const second = r.propose(p, { ...opts, now });
  // Three fast workers: the first job holds two, so no second standard pair is left.
  assert.equal(second, null);
  assert.equal(r.activeLeases(now).length, 1);
  // After the lease runs out, the pair is free again and the old lease cannot be settled.
  const later = now + 5_000;
  assert.ok(r.propose(p, { ...opts, now: later, leaseMs: 5_000 }));
  assert.throws(() => r.settle(first, true, true, later), /expired/);
  // Settling twice counts once.
  const r2 = on();
  const l = r2.propose(p, { ...opts, now })!;
  const a = r2.settle(l, true, true, now + 1);
  assert.equal(r2.settle(l, true, true, now + 2), a);
  assert.deepEqual(r2.counts(l.solver), [1, 0]);
  assert.equal(r2.ledger.length, 1);
});

test('fix 6: the pair must fit the deadline left after queueing and a safety margin', () => {
  const r = on();
  const p = [worker('a', 2000), worker('b', 2000)];
  assert.equal(r.quote(p, { deadlineMs: 5_000, overflow: false, marginMs: 0 })!.estimateMs, 4000);
  assert.ok(r.quote(p, { deadlineMs: 5_000, overflow: false })); // 1 s margin by default: 4 s left
  assert.equal(r.quote(p, { deadlineMs: 4_999, overflow: false }), null);
  assert.equal(r.quote(p, { deadlineMs: 6_000, overflow: false, queueMs: 1_500 }), null);
  assert.ok(r.quote(p, { deadlineMs: 6_500, overflow: false, queueMs: 1_500 }));
  assert.throws(() => r.quote(p, { deadlineMs: 6_000, overflow: false, queueMs: -1 }), /invalid limits/);
});

test('fix 7: the handoff from verifier to solver is only a tie-breaker after solve counts', () => {
  // 600 jobs where a random 3 to 5 of 6 workers are free each time, so counts get uneven.
  const r = on();
  const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => worker(id, 1000 + 100 * i));
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let turn: string | null = null;
  let eligible = 0;
  let taken = 0;
  let uneven = 0;
  for (let i = 0; i < 600; i++) {
    const free = all.filter(() => rand() < 0.7);
    if (free.length < 2) continue;
    const min = Math.min(...free.map((w) => r.fairness(w.id)[0]));
    const x = r.propose(free, { ...opts, now: tick() });
    if (!x) continue;
    // The solver always has the fewest solves among the free workers.
    assert.equal(r.fairness(x.solver)[0], min);
    if (turn && free.some((w) => w.id === turn)) {
      if (r.fairness(turn)[0] === min) {
        eligible++;
        // With the turn holder tied for fewest solves, it always solves next (a pair with it always fits here).
        assert.equal(x.solver, turn);
        taken++;
      } else {
        uneven++;
        assert.notEqual(x.solver, turn);
      }
    }
    const honest = rand() < 0.9;
    r.settle(x, true, honest, tick());
    turn = honest ? x.verifier : x.solver === turn ? null : turn;
  }
  assert.ok(eligible > 50 && uneven > 50, `${eligible} tied, ${uneven} uneven`);
  assert.equal(taken, eligible);
  console.log(`# handoff: taken in ${taken} of ${eligible} tied cases, passed over in ${uneven} uneven ones`);
});

test('ported: the chain\'s schedule is as the router expects, on the testnet and on a devnet with every switch on', () => {
  const child = fileURLToPath(new URL('./useful-work-schedule.child.ts', import.meta.url));
  for (const mode of ['default', 'future-dev']) {
    const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('COGITO_DEV_'))) as Record<string, string>;
    if (mode === 'future-dev') Object.assign(env, { COGITO_DEV_FAST: '1', COGITO_DEV_UPGRADE_HEIGHT: '20', COGITO_DEV_THROUGHPUT_HEIGHT: '40', COGITO_DEV_FEES_HEIGHT: '40', COGITO_DEV_PRIVACY_HEIGHT: '40', COGITO_DEV_DOVETAIL_HEIGHT: '40', COGITO_DEV_STORAGE_HEIGHT: '40' });
    const r = spawnSync(process.execPath, ['--import', 'tsx', child, mode], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr || r.stdout);
  }
});

// Keeps the type import used.
export type _L = Lease;
