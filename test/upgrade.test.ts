// Faster blocks from the upgrade height: 5 blocks of 8 s a round instead of 2 of 20 s. A round stays 40 s,
// old blocks keep their rules, and a reveal can carry the next sealed answer.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, randomHex, sha3Hex, sign, type KeyPair } from '../src/core/crypto.ts';
import { Chain, computeTxRoot, headerBytes, type Block } from '../src/core/chain.ts';
import { PARAMS } from '../src/core/params.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { blockTimeMs, commitRoundAt, maxTxPerBlock, roundBlocks, seedHeight, settledRoundAt } from '../src/core/schedule.ts';
import { buildTxFor, makeCommitment, type TxPayload } from '../src/core/tx.ts';
import { Hub } from '../src/node/hub.ts';
import { DAY, Net } from './helpers.ts';

const upgrade = PARAMS.upgrade as { fromHeight: number };
const real = upgrade.fromHeight;
afterEach(() => { upgrade.fromHeight = real; });

const answerFor = (c: Chain, round: number) => generatePuzzleWithAnswer(c.puzzleSeed(round)!, round).plainAnswer;
const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Date.now() + DAY); return f; };

test('schedule: every round lasts 40 seconds, before, across and after the switch', () => {
  assert.equal(real % PARAMS.roundBlocks, 0);
  for (const H of [real, 10]) {
    upgrade.fromHeight = H;
    const seen = new Map<number, number>();
    for (let h = Math.max(1, H - 9); h <= H + 20; h++) {
      const r = commitRoundAt(h);
      seen.set(r, (seen.get(r) ?? 0) + blockTimeMs(h));
      assert.ok(h > seedHeight(r) && h <= seedHeight(r + 1), `block ${h} is inside round ${r}`);
      assert.ok(commitRoundAt(h + 1) - r <= 1, 'no round is skipped');
      // A round settles exactly once, at the end of its reveal window.
      assert.equal(settledRoundAt(h), seedHeight(commitRoundAt(h + 1)) === h && commitRoundAt(h + 1) >= 2 ? commitRoundAt(h + 1) - 2 : null);
    }
    for (const [r, ms] of [...seen].slice(1, -1)) assert.equal(ms, 40_000, `round ${r}`);
  }
  upgrade.fromHeight = real;
  assert.deepEqual([blockTimeMs(real), roundBlocks(real), maxTxPerBlock(real)], [20_000, 2, 500]);
  assert.deepEqual([blockTimeMs(real + 1), roundBlocks(real + 1), maxTxPerBlock(real + 1)], [8_000, 5, 200]);
});

test('mining carries on across the switch: same rewards, streak and total supply, and followers agree', () => {
  const run = (H: number) => {
    upgrade.fromHeight = H;
    const net = new Net();
    const key = generateKeyPair();
    net.fund(key.address);
    net.block();
    let held = null as { round: number; answer: string; salt: string } | null;
    // Answer 12 rounds, each with a normal reveal and commit.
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
    assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
    const s = net.chain.miners.get(key.address)!;
    return { solves: s.solves, best: s.bestStreak, mined: net.chain.getAccount(key.address).balance, rounds: [...net.chain.rounds.keys()] };
  };
  const across = run(10);
  assert.equal(across.solves, 12);
  assert.equal(across.best, 12);
  assert.deepEqual(across, run(real));
});

/** A chain past the switch, with `key` funded and the first new round open. */
function upgradedNet(H = 4) {
  upgrade.fromHeight = H;
  const net = new Net();
  const key = generateKeyPair();
  net.fund(key.address);
  while (net.chain.height < H) net.block();
  return { net, key };
}
const seal = (net: Net, key: KeyPair, round: number) => { const s = { round, answer: answerFor(net.chain, round), salt: randomHex() }; return { s, commitment: makeCommitment(round, s.answer, key.address, s.salt) }; };

test('one transaction reveals an answer and seals the next', () => {
  const { net, key } = upgradedNet();
  const r = net.chain.miningStatus().commitRound;
  const a = seal(net, key, r);
  assert.ok(net.submit(key.address, key, { type: 'commit', round: r, commitment: a.commitment }).ok);
  for (let i = 0; i < 5; i++) net.block();
  const b = seal(net, key, r + 1);
  assert.ok(net.submit(key.address, key, { type: 'reveal', ...a.s, next: { commitment: b.commitment, agent: { model: 'm' } } }).ok);
  net.block();
  const again = net.submit(key.address, key, { type: 'commit', round: r + 1, commitment: b.commitment });
  assert.ok(!again.ok && /already committed/.test(again.error));
  for (let i = 0; i < 4; i++) net.block();
  assert.ok(net.submit(key.address, key, { type: 'reveal', ...b.s }).ok);
  for (let i = 0; i < 5; i++) net.block();
  assert.equal(net.chain.rounds.get(r)!.solvers.length, 1);
  assert.equal(net.chain.rounds.get(r + 1)!.solvers.length, 1);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());

  for (const next of [{ commitment: 'zz' }, null, { commitment: b.commitment, more: 1 }, { commitment: b.commitment, agent: { x: 1 } }])
    assert.equal(net.submit(key.address, key, { type: 'reveal', ...b.s, next } as never).ok, false);
});

test('the signature covers the next sealed answer: changing it is refused', () => {
  const { net, key } = upgradedNet();
  const p: TxPayload = { type: 'reveal', round: 1, answer: '1', salt: 'ab'.repeat(32), next: { commitment: 'cd'.repeat(32) } };
  const tx = buildTxFor(key.address, key, 0, p, net.chain.genesisHash);
  (tx.payload as { next: { commitment: string } }).next.commitment = 'ef'.repeat(32);
  const r = net.chain.submitTx(tx);
  assert.ok(!r.ok && /invalid signature/.test(r.error));
});

test('before the switch: not admitted, and an old block holding one keeps its old meaning', () => {
  upgrade.fromHeight = real;
  const net = new Net();
  const key = generateKeyPair();
  net.fund(key.address);
  net.toRoundStart(); net.block(); net.toRoundStart();
  const r = net.chain.miningStatus().commitRound;
  const a = seal(net, key, r);
  assert.ok(net.submit(key.address, key, { type: 'commit', round: r, commitment: a.commitment }).ok);
  net.block(); net.block();
  const p = { type: 'reveal', ...a.s, next: { commitment: 'cd'.repeat(32) } } as TxPayload;
  const refused = net.submit(key.address, key, p);
  assert.ok(!refused.ok && /only after block/.test(refused.error));
  const tx = buildTxFor(key.address, key, net.chain.getAccount(key.address).pendingNonce, p, net.chain.genesisHash);
  (net.chain as unknown as { addPending: (t: unknown, h: string) => void }).addPending(tx, 'x');
  assert.equal(net.block().txs.length, 1);
  // Not counted as an answer for the next round.
  assert.ok(net.submit(key.address, key, { type: 'commit', round: r + 1, commitment: 'ab'.repeat(32) }).ok);
});

test('after the switch a block with more than 200 transactions is refused', () => {
  const { net, key } = upgradedNet(2);
  const txs = Array.from({ length: 201 }, (_, i) => buildTxFor(key.address, key, i, { type: 'team_leave' }, net.chain.genesisHash));
  const good = net.chain.blocks.at(-1)!;
  const header = { height: good.height + 1, prevHash: good.hash, timestamp: good.timestamp + 1, proposer: net.v.address, txRoot: computeTxRoot(txs), stateRoot: '' };
  const bytes = headerBytes(header);
  const b: Block = { ...header, txs, hash: sha3Hex(bytes), signature: sign(net.v.alg, net.v.secretKey, bytes) };
  assert.throws(() => net.chain.applyBlock(b, Date.now() + DAY), /more than 200/);
});

test('hub: a steady miner needs one transaction a round; a lone answer is still revealed in time', () => {
  const { net, key } = upgradedNet();
  const hub = new Hub(net.chain, mkdtempSync(join(tmpdir(), 'cogito-up-')), (tx) => net.chain.submitTx(tx));
  const j = hub.join(key.address);
  assert.ok(net.submit(key.address, key, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + DAY }).ok);
  const step = () => { const b = net.block(); hub.tick(); return b.txs.filter((t) => t.payload.type === 'commit' || t.payload.type === 'reveal').length; };
  const opening = net.chain.miningStatus().commitRound;
  while (net.chain.miningStatus().commitRound === opening) step(); // starts at a fresh round
  let sent = 0;
  const rounds: number[] = [];
  for (let i = 0; i < 6; i++) {
    const r = net.chain.miningStatus().commitRound;
    rounds.push(r);
    step(); // the AI thinks for a block
    hub.answer(j.token, answerFor(net.chain, r), {}, r);
    while (net.chain.miningStatus().commitRound === r) sent += step();
  }
  for (let i = 0; i < 10; i++) sent += step(); // stops answering: the last one is revealed alone
  assert.equal(sent, 7, '6 answers: 1 commit, 5 joined, 1 reveal (it was 12)');
  for (const r of rounds) assert.ok(net.chain.rounds.get(r)!.solvers.some((s) => s.address === key.address), `round ${r}`);
});
