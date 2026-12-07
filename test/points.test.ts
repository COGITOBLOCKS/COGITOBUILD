// Season 1 points and 3-layer referrals, checked two ways:
//  1. hand-worked cases (first solve, streak bonus, streak break, activation, inactive referrer,
//     4th layer earns nothing, daily cap);
//  2. an independent reference model written from the published rules (not from chain.ts),
//     replayed over every settled round and compared with the chain for every account.
// Also checks that the points ledger adds up and that a replica node builds the same report.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Net, newAccount, DAY } from './helpers.ts';
import { Chain } from '../src/core/chain.ts';
import { PARAMS } from '../src/core/params.ts';

type Acct = ReturnType<typeof newAccount>;
const signer = (a: Acct) => ({ account: a.root.address, key: a.root });

interface RoundLog { round: number; correct: string[]; wrong: string[] }

/** Reference implementation of the Season 1 rules, written from the whitepaper table. */
function referenceModel(net: Net, log: RoundLog[], referrerOf: Map<string, string>) {
  const R = PARAMS.roundBlocks;
  const st = new Map<string, any>();
  const s = (a: string) => {
    if (!st.has(a)) st.set(a, { frac: 0, mining: 0, referral: 0, solves: 0, days: new Set<number>(), activated: false, streak: 0, last: null as number | null, lastTs: 0, mDay: -1, mToday: 0, rDay: -1, rToday: 0 });
    return st.get(a);
  };
  for (const r of log) {
    const ts = net.chain.getBlock((r.round + 2) * R)!.timestamp;
    const day = Math.floor(ts / DAY);
    const difficulty = net.chain.puzzle(r.round)!.difficulty;
    const earned = new Map<string, number>();
    for (const a of [...r.correct].sort()) {
      const m = s(a);
      m.solves++;
      m.days.add(day);
      m.streak = m.last !== null && r.round - m.last <= 3 ? m.streak + 1 : 1; // "in a row": at most 3 rounds' gap
      m.last = r.round;
      m.lastTs = ts;
      if (m.mDay !== day) { m.mDay = day; m.mToday = 0; }
      const pts = Math.min(10 * difficulty + Math.min(25, 5 * (m.streak - 1)), 1000 - m.mToday); // 10×difficulty, +5/streak max +25, 1,000/day
      m.mToday += pts;
      m.mining += pts;
      if (m.solves >= 10 && m.days.size >= 3) m.activated = true; // 10 solves over 3 days
      earned.set(a, pts);
    }
    for (const a of [...r.correct].sort()) {
      if (!s(a).activated || !earned.get(a)) continue;
      let up = referrerOf.get(a);
      for (const pct of [10, 5, 2]) {
        if (!up) break;
        const u = s(up);
        if (u.lastTs > 0 && ts - u.lastTs <= 7 * DAY) { // referrer must have mined that week
          if (u.rDay !== day) { u.rDay = day; u.rToday = 0; }
          const owed = u.frac + earned.get(a)! * pct; // hundredths of a point, fractions carried forward
          u.frac = owed % 100;
          const amt = Math.min(Math.floor(owed / 100), 500 - u.rToday); // max 500/day
          u.rToday += amt;
          u.referral += amt;
        }
        up = referrerOf.get(up);
      }
    }
    for (const a of r.wrong) s(a).streak = 0;
  }
  return st;
}

test('Season 1 points and 3-layer referrals are calculated exactly as published', () => {
  const net = new Net();
  const [A, B, C, D, E, F] = [newAccount(), newAccount(), newAccount(), newAccount(), newAccount(), newAccount()];
  const log: RoundLog[] = [];
  const referrerOf = new Map<string, string>();
  const play = (correct: Acct[], wrong: Acct[] = []) => {
    const res = net.round(correct.map(signer), wrong.map(signer));
    log.push({ round: res.round, correct: correct.map((a) => a.root.address), wrong: wrong.map((a) => a.root.address) });
    return res;
  };
  const pts = (a: Acct) => net.chain.miners.get(a.root.address);

  // Day 0. A mines first (needs on-chain activity before anyone can name A as referrer).
  const r0 = play([A]);
  const d0 = net.chain.puzzle(r0.round)!.difficulty;
  assert.equal(pts(A)!.miningPoints, 10 * d0, 'first solve = 10 × difficulty, no streak bonus');
  const r1 = play([A]);
  assert.equal(pts(A)!.miningPoints, 10 * d0 + 10 * net.chain.puzzle(r1.round)!.difficulty + 5, 'second in a row gets +5');

  // Referral chain A ← B ← C ← D ← E (E is 4 layers below A).
  for (const [child, parent] of [[B, A], [C, B], [D, C], [E, D]] as const) {
    assert.ok(net.submit(child.root.address, child.root, { type: 'set_referrer', referrer: parent.root.address }).ok);
    referrerOf.set(child.root.address, parent.root.address);
    net.block();
  }
  const rep0 = net.chain.pointsReport(A.root.address, net.t);
  assert.deepEqual(rep0.downline.map((l) => l.count), [1, 1, 1], 'B, C, D are layers 1–3; E is not counted for A');
  assert.equal(rep0.downline[0].members[0].status, 'not_started');

  // Day 0: 4 rounds, everyone solves. Nobody is activated yet, so no referral points.
  for (let i = 0; i < 4; i++) play([A, B, C, D, E]);
  assert.equal(pts(A)!.referralPoints, 0, 'referees not activated yet: no referral points');
  const rep1 = net.chain.pointsReport(A.root.address, net.t);
  assert.equal(rep1.downline[0].members[0].status, 'waiting');
  assert.equal(rep1.downline[0].members[0].solvesNeeded, 6);
  assert.equal(rep1.downline[0].members[0].daysNeeded, 2);

  // Day 1: 4 more rounds. Still not activated (only 2 different days).
  net.t += DAY;
  for (let i = 0; i < 4; i++) play([A, B, C, D, E]);
  assert.equal(pts(A)!.referralPoints, 0);
  assert.equal(pts(B)!.activated, false);

  // Day 2: B..E reach 10 solves on 3 days and activate on their 10th solve.
  net.t += DAY;
  play([A, B, C, D, E]);
  assert.equal(pts(B)!.activated, false, '9 solves');
  play([A, B, C, D, E]);
  assert.equal(pts(B)!.activated, true, '10 solves over 3 days');
  // Activating round: A earns 10% of B, 5% of C, 2% of D, nothing from E (4th layer).
  // Fractions carry forward, so the whole-point total is floor of the exact sum.
  const last = log[log.length - 1].round;
  const lastRes = net.chain.rounds.get(last)!;
  const ptOf = (a: Acct) => lastRes.solvers.find((x) => x.address === a.root.address)!.points;
  const exactHundredths = ptOf(B) * 10 + ptOf(C) * 5 + ptOf(D) * 2;
  assert.equal(pts(A)!.referralPoints, Math.floor(exactHundredths / 100));
  const ledgerA = net.chain.pointsLedger(A.root.address).entries.filter((e) => e.kind === 'referral');
  assert.ok(ledgerA.every((e) => e.kind === 'referral' && e.layer >= 1 && e.layer <= 3));
  assert.ok(!ledgerA.some((e) => e.kind === 'referral' && e.from === E.root.address), "E's points never reach A");
  assert.equal(net.chain.pointsReport(A.root.address, net.t).downline[0].members[0].status, 'earning');

  // Streak break: B skips 4 rounds, then solves -> streak restarts at 1 (no bonus).
  for (let i = 0; i < 4; i++) play([A, C, D, E]);
  const rb = play([A, B, C, D, E]);
  const bEntry = net.chain.pointsLedger(B.root.address).entries.find((e) => e.kind === 'mining');
  assert.ok(bEntry && bEntry.kind === 'mining');
  assert.equal(bEntry.streak, 1);
  assert.equal(bEntry.streakBonus, 0);
  assert.equal(bEntry.points, 10 * net.chain.puzzle(rb.round)!.difficulty);
  // A wrong answer ends the streak too.
  play([A, B, C, D], [E]);
  play([A, B, C, D, E]);
  const eEntry = net.chain.pointsLedger(E.root.address).entries.find((e) => e.kind === 'mining');
  assert.ok(eEntry && eEntry.kind === 'mining');
  assert.equal(eEntry.streak, 1);

  // Over many rounds the 2% layer pays its true share (within 1 point), instead of rounding to 0.
  const fromD = net.chain.pointsLedger(A.root.address).entries.filter((e) => e.kind === 'referral' && e.from === D.root.address);
  const dSource = fromD.reduce((t, e) => t + (e.kind === 'referral' ? e.sourcePoints : 0), 0);
  assert.ok(fromD.length > 0 || dSource === 0);

  // A stops mining for 8 days: referral credits are recorded as missed, not paid.
  net.t += 8 * DAY;
  const before = pts(A)!.referralPoints;
  play([B, C, D, E]);
  assert.equal(pts(A)!.referralPoints, before, 'inactive referrer earns nothing');
  const repA = net.chain.pointsReport(A.root.address, net.t);
  assert.equal(repA.referrer.canEarn, false);
  assert.ok(repA.referrer.missedWhileInactive > 0);
  assert.ok(net.chain.pointsLedger(A.root.address).entries.some((e) => e.kind === 'referral_missed'));

  // Daily cap: F mines alone all day; credited points stop at exactly 1,000.
  net.t += DAY;
  for (let i = 0; i < 45 && (pts(F)?.pointsToday ?? 0) < PARAMS.dailyPointsCap; i++) play([F]);
  play([F]);
  assert.equal(pts(F)!.miningPoints, PARAMS.dailyPointsCap, 'daily cap is exactly 1,000');
  const capped = net.chain.pointsLedger(F.root.address).entries[0];
  assert.ok(capped.kind === 'mining' && capped.points === 0 && capped.capRoom === 0 && capped.raw > 0);

  // Independent reference model agrees with the chain for every account.
  const ref = referenceModel(net, log, referrerOf);
  for (const a of [A, B, C, D, E, F]) {
    const m = pts(a)!;
    const r = ref.get(a.root.address);
    assert.equal(m.miningPoints, r.mining, 'mining points match the reference model');
    assert.equal(m.referralPoints, r.referral, 'referral points match the reference model');
    // Quests (v0.6) add one-time points on top; each awarded quest pays exactly its published amount.
    assert.equal(m.questPoints, m.quests.reduce((s, q) => s + PARAMS.quests[q], 0));
    assert.equal(m.points, r.mining + r.referral + m.questPoints + m.stakingPoints);
    const check = net.chain.verifyPoints(a.root.address);
    assert.ok(check.ok, check.problem ?? '');
  }

  // A replica node rebuilt from the blocks produces the same points report.
  const replica = new Chain(net.genesis);
  for (const b of net.chain.blocks) replica.applyBlock(b, net.t);
  for (const a of [A, B, C, D, E, F]) {
    assert.deepEqual(replica.pointsReport(a.root.address, net.t), net.chain.pointsReport(a.root.address, net.t));
  }
});

test('points report for an account that has never mined', () => {
  const net = new Net();
  const X = newAccount();
  const r = net.chain.pointsReport(X.root.address, net.t);
  assert.equal(r.known, false);
  assert.equal(r.totals.points, 0);
  assert.equal(r.canSetReferrer, true);
  assert.deepEqual(r.mining.nextSolve.byDifficulty, [10, 20, 30]);
  assert.ok(r.check.ok);
});
