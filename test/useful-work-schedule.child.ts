// Run by useful-work-router.test.ts in its own process, so the devnet switches apply to it alone.
import assert from 'node:assert/strict';
import { PARAMS } from '../src/core/params.ts';
import * as s from '../src/core/schedule.ts';
import { Router } from '../src/useful-work/router.ts';

const m = { accuracy: 1, p95: 2000 };
const pool = ['a', 'b'].map((id) => ({ id, operator: `op-${id}`, provider: `lab-${id}`, online: true, accepted: true, compatible: true, qualified: true, solve: m, verify: m }));
assert.equal(s.scheduleProblem(), null);
for (const h of process.argv[2] === 'default' ? [109_524] : [40, 41]) {
  const active = h === 41;
  assert.equal(s.maxTxPerBlock(h), active ? 2500 : 200);
  assert.equal(s.roundBlocks(h), active ? 3 : 10);
  assert.equal(s.roundRewardUnits(s.commitRoundAt(h)), active ? 60_000_000 : 200_000_000);
  for (const f of [s.privacyOn, s.feesCharged, s.signaturesAggregated]) assert.equal(f(h), active);
  assert.equal(h > PARAMS.storage.fromHeight, active);
  assert.equal(new Router({ enabled: true }).quote(pool, { deadlineMs: 10_000, overflow: false })!.estimateMs, 4000);
}
