// The rules from the upgrade height: 8 s blocks, 80 s rounds that pay 200 COGITA, a mining fee, 20 COGITA to
// mine, silent validators removed, a faster state root. Old blocks keep their rules.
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

const upgrade = PARAMS.upgrade as { fromHeight: number; maxValidators: number; validatorMaxSilentBlocks: number };
const real = upgrade.fromHeight;
afterEach(() => { upgrade.fromHeight = real; });

const answerFor = (c: Chain, round: number) => generatePuzzleWithAnswer(c.puzzleSeed(round)!, round).plainAnswer;
const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Math.max(net.t, Date.now()) + DAY); return f; };

test('schedule: a round lasts 40 seconds before the switch and 80 after, none is cut or skipped', () => {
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
    for (const [r, ms] of [...seen].slice(1, -1)) assert.equal(ms, r < H / 2 ? 40_000 : 80_000, `round ${r}`);
  }
  upgrade.fromHeight = real;
  assert.deepEqual([blockTimeMs(real), roundBlocks(real), maxTxPerBlock(real)], [20_000, 2, 500]);
  assert.deepEqual([blockTimeMs(real + 1), roundBlocks(real + 1), maxTxPerBlock(real + 1)], [8_000, 10, 200]);
});

test('mining carries on across the switch: same answers and streak, old rounds pay 100, new ones 200, and followers agree', () => {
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
  const before = run(real);
  assert.deepEqual([across.solves, across.best, across.rounds], [before.solves, before.best, before.rounds]);
  // Rounds 1-4 were opened under the old rules (one of them settles after the switch); 5-12 pay double, less the fee.
  assert.equal(across.mined - before.mined, 8 * (100_000_000 - 400_000));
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
  for (let i = 0; i < 10; i++) net.block();
  const b = seal(net, key, r + 1);
  assert.ok(net.submit(key.address, key, { type: 'reveal', ...a.s, next: { commitment: b.commitment, agent: { model: 'm' } } }).ok);
  net.block();
  const again = net.submit(key.address, key, { type: 'commit', round: r + 1, commitment: b.commitment });
  assert.ok(!again.ok && /already committed/.test(again.error));
  for (let i = 0; i < 9; i++) net.block();
  assert.ok(net.submit(key.address, key, { type: 'reveal', ...b.s }).ok);
  for (let i = 0; i < 10; i++) net.block();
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
  for (let i = 0; i < 20; i++) sent += step(); // stops answering: the last one is revealed alone
  assert.equal(sent, 7, '6 answers: 1 commit, 5 joined, 1 reveal (it was 12)');
  for (const r of rounds) assert.ok(net.chain.rounds.get(r)!.solvers.some((s) => s.address === key.address), `round ${r}`);
});

const COGITA = 1_000_000;
const commit = (net: Net, account: string, key: KeyPair) => {
  const round = net.chain.miningStatus().commitRound;
  return net.submit(account, key, { type: 'commit', round, commitment: 'ab'.repeat(32) });
};
const balance = (net: Net, a: string) => net.chain.getAccount(a).balance;

test('after the switch an answer burns 0.4 COGITA on its own, 0.1 with the reveal before it; before it, nothing', () => {
  upgrade.fromHeight = 6;
  const net = new Net();
  const key = generateKeyPair();
  net.fund(key.address, 100 * COGITA);
  net.block(); net.block();
  assert.ok(commit(net, key.address, key).ok);
  net.block();
  assert.equal(balance(net, key.address), 100 * COGITA);
  while (net.chain.height < 6) net.block();
  const supply = net.chain.supplyUnits(), burned = net.chain.burnedUnits;
  const r = net.chain.miningStatus().commitRound;
  const a = seal(net, key, r);
  assert.ok(net.submit(key.address, key, { type: 'commit', round: r, commitment: a.commitment }).ok);
  net.block();
  assert.equal(balance(net, key.address), 99.6 * COGITA);
  while (net.chain.miningStatus().commitRound === r) net.block();
  assert.ok(net.submit(key.address, key, { type: 'reveal', ...a.s, next: { commitment: 'cd'.repeat(32) } }).ok);
  net.block();
  assert.equal(balance(net, key.address), 99.5 * COGITA);
  assert.equal(net.chain.burnedUnits - burned, 0.5 * COGITA);
  assert.equal(net.chain.supplyUnits(), supply - 0.5 * COGITA);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('after the switch mining needs 20 COGITA, staked coins included, and the fee in the wallet', () => {
  const { net } = upgradedNet();
  const [poor, exact, stakedK, delegator, empty] = Array.from({ length: 5 }, () => generateKeyPair());
  const val = generateKeyPair();
  net.fund(val.address, 50_000 * COGITA + 5 * COGITA);
  net.fund(poor.address, 20 * COGITA - 1);
  net.fund(exact.address, 20 * COGITA);
  for (const k of [stakedK, delegator, empty]) net.fund(k.address, 21 * COGITA);
  net.block();
  assert.ok(net.submit(val.address, val, { type: 'validator_register', moniker: 'val' }).ok);
  net.block();
  assert.ok(net.submit(stakedK.address, stakedK, { type: 'stake', amount: 20 * COGITA }).ok);
  assert.ok(net.submit(delegator.address, delegator, { type: 'stake', amount: 20 * COGITA, validator: val.address }).ok);
  assert.ok(net.submit(empty.address, empty, { type: 'stake', amount: 21 * COGITA }).ok);
  net.block();
  const no = (r: ReturnType<typeof commit>, re: RegExp) => assert.ok(!r.ok && re.test(r.error), JSON.stringify(r));
  no(commit(net, poor.address, poor), /at least 20 COGITA/);
  no(commit(net, generateKeyPair().address, poor), /./);
  no(commit(net, empty.address, empty), /burns 0\.4 COGITA/);
  for (const k of [exact, stakedK, delegator]) assert.ok(commit(net, k.address, k).ok);
  net.block();
  assert.equal(net.chain.miners.get(stakedK.address)!.attempts, 1);
  // Coins being unstaked are on their way out: they do not count.
  assert.ok(net.submit(stakedK.address, stakedK, { type: 'unstake', amount: 20 * COGITA }).ok);
  while (net.chain.miningStatus().blocksLeftToCommit !== 10) net.block();
  no(commit(net, stakedK.address, stakedK), /at least 20 COGITA/);
  // A waiting transfer is taken into account.
  const rich = generateKeyPair();
  net.fund(rich.address, 30 * COGITA);
  net.block();
  assert.ok(net.submit(rich.address, rich, { type: 'transfer', to: poor.address, amount: 15 * COGITA }).ok);
  no(commit(net, rich.address, rich), /at least 20 COGITA/);
});

test('a block that seals an answer without the coins for it is refused', () => {
  const { net } = upgradedNet();
  const poor = generateKeyPair();
  net.fund(poor.address, 5 * COGITA);
  net.block();
  const f = replay(net);
  const tx = buildTxFor(poor.address, poor, 0, { type: 'commit', round: net.chain.miningStatus().commitRound, commitment: 'ab'.repeat(32) }, net.chain.genesisHash);
  const header = { height: f.height + 1, prevHash: f.tipHash, timestamp: f.tip!.timestamp + 1, proposer: net.v.address, txRoot: computeTxRoot([tx]), stateRoot: '' };
  const bytes = headerBytes(header);
  assert.throws(() => f.applyBlock({ ...header, txs: [tx], hash: sha3Hex(bytes), signature: sign(net.v.alg, net.v.secretKey, bytes) }, Date.now() + DAY), /at least 20 COGITA/);
});

test('silent validators are removed after 2 days of blocks, everyone gets the coins back, and they may return', () => {
  const max = upgrade.validatorMaxSilentBlocks;
  upgrade.validatorMaxSilentBlocks = 30;
  try {
    upgrade.fromHeight = 6;
    const net = new Net();
    const [silent, online, left, d1] = Array.from({ length: 4 }, () => generateKeyPair());
    for (const k of [silent, online, left]) net.fund(k.address, 100_001 * COGITA);
    net.fund(d1.address, 100 * COGITA);
    net.block();
    for (const k of [silent, online, left]) assert.ok(net.submit(k.address, k, { type: 'validator_register', moniker: 'val' }).ok);
    net.block();
    assert.ok(net.submit(d1.address, d1, { type: 'stake', amount: 40 * COGITA, validator: silent.address }).ok);
    assert.ok(net.submit(d1.address, d1, { type: 'stake', amount: 10 * COGITA, validator: online.address }).ok);
    assert.ok(net.submit(left.address, left, { type: 'validator_exit' }).ok);
    net.block();
    const supply = () => net.chain.supplyUnits();
    const total = supply();
    // Counting starts at the switch: nobody goes before block 36.
    const beat = () => { net.t += 1_600_000; const b = net.chain.tip!; assert.ok(net.submit(online.address, online, { type: 'heartbeat', height: b.height, hash: b.hash }).ok); net.block(); };
    while (net.chain.height < 20) net.block();
    beat();
    while (net.chain.height < 36) net.block();
    assert.equal(net.chain.validators.get(silent.address)!.status, 'active');
    net.block();
    const v = net.chain.validators.get(silent.address)!;
    assert.deepEqual([v.status, v.removed, v.exitedAtHeight, v.bondUnits], ['exited', true, 37, 0]);
    assert.equal(net.chain.validators.get(online.address)!.status, 'active', 'its heartbeat counts');
    assert.equal(balance(net, d1.address), 90 * COGITA);
    assert.equal(balance(net, silent.address), 50_001 * COGITA);
    assert.equal(supply(), total);
    // It can register again at once if it has another 50,000; one that left by itself cannot.
    assert.ok(net.submit(silent.address, silent, { type: 'validator_register', moniker: 'back' }).ok);
    const no = net.submit(left.address, left, { type: 'validator_register', moniker: 'left' });
    assert.ok(!no.ok && /was a validator before/.test(no.error));
    net.block();
    assert.equal(net.chain.validators.get(silent.address)!.status, 'active');
    const f = replay(net);
    assert.equal(f.stateRoot(), net.chain.stateRoot());
    net.t += 7 * DAY;
    f.applyBlock(net.block(), net.t);
    assert.equal(balance(net, silent.address), 50_001 * COGITA, 'the first bond is back');
    assert.equal(f.stateRoot(), net.chain.stateRoot());
    assert.equal(supply(), total);
  } finally {
    upgrade.validatorMaxSilentBlocks = max;
  }
});

test('at most 20 active validators after the switch; a place opens when one leaves', () => {
  const max = upgrade.maxValidators;
  upgrade.maxValidators = 2;
  try {
    const { net } = upgradedNet();
    const ks = Array.from({ length: 3 }, () => generateKeyPair());
    for (const k of ks) net.fund(k.address, 60_000 * COGITA);
    net.block();
    const reg = (k: KeyPair) => net.submit(k.address, k, { type: 'validator_register', moniker: 'val' });
    // All three are admitted, but the block takes only two.
    for (const k of ks) assert.ok(reg(k).ok);
    net.block();
    assert.equal(net.chain.activeValidators(), 2);
    const no = reg(ks[2]);
    assert.ok(!no.ok && /places are taken/.test(no.error));
    assert.ok(net.submit(ks[0].address, ks[0], { type: 'validator_exit' }).ok);
    net.block();
    assert.ok(reg(ks[2]).ok);
  } finally {
    upgrade.maxValidators = max;
  }
  assert.equal(max, 20);
});

test('the fast state root always equals one computed from nothing, also after a refused block', () => {
  const { net, key } = upgradedNet();
  const others = Array.from({ length: 6 }, () => generateKeyPair());
  const fresh = () => { (net.chain as unknown as { accountHashes: WeakMap<object, string> }).accountHashes = new WeakMap(); return net.chain.stateRoot(); };
  const same = () => { const fast = net.chain.stateRoot(); assert.equal(fast, fresh()); assert.equal(fast, net.chain.tip!.stateRoot); };
  for (const k of others) net.fund(k.address, 100 * COGITA);
  net.block(); same();
  net.submit(key.address, key, { type: 'key_add', role: 'device', alg: others[5].alg, publicKey: others[5].publicKey, dailyLimitUnits: 50 * COGITA });
  net.submit(others[0].address, others[0], { type: 'set_referrer', referrer: key.address });
  net.submit(others[1].address, others[1], { type: 'stake', amount: 5 * COGITA });
  net.block(); same();
  assert.ok(net.submit(key.address, others[5], { type: 'transfer', to: others[2].address, amount: COGITA }).ok);
  for (const k of others.slice(0, 5)) commit(net, k.address, k);
  net.block(); same();
  net.submit(key.address, key, { type: 'key_remove', key: others[5].address });
  net.submit(others[1].address, others[1], { type: 'unstake', amount: 5 * COGITA });
  net.block(); same();
  net.t += 8 * DAY; net.block(); same();
  // A block whose root is wrong is undone completely, hashes included.
  const f = replay(net);
  const before = f.stateRoot();
  net.fund(others[3].address, COGITA);
  const good = net.block();
  const header = { height: good.height, prevHash: good.prevHash, timestamp: good.timestamp, proposer: good.proposer, txRoot: good.txRoot, stateRoot: '00' };
  const bytes = headerBytes(header);
  assert.throws(() => f.applyBlock({ ...header, txs: good.txs, hash: sha3Hex(bytes), signature: sign(net.v.alg, net.v.secretKey, bytes) }, net.t), /stateRoot mismatch/);
  assert.equal(f.stateRoot(), before);
  f.applyBlock(good, net.t);
  assert.equal(f.stateRoot(), net.chain.stateRoot());
});
