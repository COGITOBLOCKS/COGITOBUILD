// PARAMS.throughput: 2,500 transactions a block and 24-second rounds (3 blocks of 8 s), off until its height.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { Chain } from '../src/core/chain.ts';
import { generateKeyPair, randomHex } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { blockTimeMs, commitFeeUnits, commitRoundAt, joinedCommitFeeUnits, maxTxPerBlock, roundBlocks, roundRewardUnits, scheduleProblem, seedHeight, settledRoundAt } from '../src/core/schedule.ts';
import { makeCommitment } from '../src/core/tx.ts';
import { DAY, Net } from './helpers.ts';

const U = PARAMS.upgrade as { fromHeight: number };
const T = PARAMS.throughput as { fromHeight: number };
const real = { u: U.fromHeight, t: T.fromHeight };
afterEach(() => { U.fromHeight = real.u; T.fromHeight = real.t; });

const answerFor = (c: Chain, round: number) => generatePuzzleWithAnswer(c.puzzleSeed(round)!, round).plainAnswer;
const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Math.max(net.t, Date.now()) + DAY); return f; };

test('off on the public testnet: nothing after the upgrade changes', () => {
  assert.ok(real.t > 1e12);
  assert.equal(scheduleProblem(), null);
  for (const h of [real.u + 1, real.u + 1_000_000]) assert.deepEqual([blockTimeMs(h), roundBlocks(h), maxTxPerBlock(h), commitFeeUnits(h)], [8_000, 10, 200, 400_000]);
});

test('schedule: 40 s rounds, then 80 s, then 24 s; none cut, none skipped, each settles once', () => {
  U.fromHeight = 10;
  T.fromHeight = 40;
  assert.equal(scheduleProblem(), null);
  const seen = new Map<number, number>();
  for (let h = 1; h <= 70; h++) {
    const r = commitRoundAt(h);
    seen.set(r, (seen.get(r) ?? 0) + blockTimeMs(h));
    assert.ok(h > seedHeight(r) && h <= seedHeight(r + 1), `block ${h} is inside round ${r}`);
    assert.ok(commitRoundAt(h + 1) - r <= 1, 'no round is skipped');
    assert.equal(settledRoundAt(h), seedHeight(commitRoundAt(h + 1)) === h && commitRoundAt(h + 1) >= 2 ? commitRoundAt(h + 1) - 2 : null);
  }
  // Rounds 0-4 before the upgrade, 5-7 of 10 blocks, then rounds of 3 from round 8 (block 41).
  for (const [r, ms] of [...seen].slice(0, -1)) assert.equal(ms, r < 5 ? 40_000 : r < 8 ? 80_000 : 24_000, `round ${r}`);
  assert.deepEqual([maxTxPerBlock(40), maxTxPerBlock(41)], [200, 2_500]);
  assert.deepEqual([roundRewardUnits(7), roundRewardUnits(8)], [200_000_000, 60_000_000]);
  assert.deepEqual([joinedCommitFeeUnits(40), joinedCommitFeeUnits(41)], [100_000, 30_000]);
});

test('a height that would cut a round in two is refused', () => {
  U.fromHeight = 10;
  T.fromHeight = 45;
  assert.match(scheduleProblem()!, /multiple of upgrade.roundBlocks/);
  T.fromHeight = 8;
  assert.match(scheduleProblem()!, /after upgrade.fromHeight/);
});

test('mining carries on across the switch: every round is paid once, at its own era\'s reward, and a follower agrees', () => {
  U.fromHeight = 4;
  T.fromHeight = 24;
  const net = new Net();
  const key = generateKeyPair();
  net.fund(key.address);
  net.block();
  let held = null as { round: number; answer: string; salt: string } | null;
  while (commitRoundAt(net.chain.height + 1) < 14) {
    const m = net.chain.miningStatus();
    if (held && held.round === m.revealRound) {
      assert.ok(net.submit(key.address, key, { type: 'reveal', ...held }).ok);
      held = null;
    }
    if (!held && m.commitRound >= 1 && m.commitRound <= 12) {
      const a = { round: m.commitRound, answer: answerFor(net.chain, m.commitRound), salt: randomHex() };
      if (net.submit(key.address, key, { type: 'commit', round: a.round, commitment: makeCommitment(a.round, a.answer, key.address, a.salt) }).ok) held = a;
    }
    net.block();
  }
  while (!net.chain.rounds.has(12)) net.block();
  for (let r = 1; r <= 12; r++) assert.equal(net.chain.rounds.get(r)?.solvers.length, 1, `round ${r} solved`);
  assert.equal(net.chain.miners.get(key.address)!.bestStreak, 12);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
  // Rounds 0-1 of 2 blocks, 2-3 of 10 blocks (blocks 5-24), then 3-block rounds from round 4.
  assert.deepEqual([roundRewardUnits(1), roundRewardUnits(3), roundRewardUnits(4)], [100_000_000, 200_000_000, 60_000_000]);
  assert.equal(seedHeight(4), 24);
});

test('a block may hold 2,500 transactions', () => {
  U.fromHeight = 2;
  T.fromHeight = 12;
  assert.equal(maxTxPerBlock(13), 2_500);
  assert.equal(maxTxPerBlock(12), 200);
});
