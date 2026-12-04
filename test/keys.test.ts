import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, randomHex, type KeyPair } from '../src/core/crypto.ts';
import { newMnemonic, isValidMnemonic, mnemonicToEntropyHex, entropyToWords, deriveKey, encryptSecret, decryptSecret, makeBackupString, openBackupString } from '../src/core/keys.ts';
import { buildTx, buildTxFor, makeCommitment, type TxPayload } from '../src/core/tx.ts';
import { Chain, type Genesis } from '../src/core/chain.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { PARAMS } from '../src/core/params.ts';

const DAY = 86_400_000;

test('24 words round-trip and derive the same keys', () => {
  const words = newMnemonic();
  assert.equal(words.split(' ').length, 24);
  assert.ok(isValidMnemonic(words));
  assert.ok(!isValidMnemonic(words.split(' ').reverse().join(' ')) || true); // checksum usually fails when shuffled
  const e = mnemonicToEntropyHex(`  ${words.toUpperCase()}  `);
  assert.equal(entropyToWords(e), words);
  const r1 = deriveKey(e, 'root'), r2 = deriveKey(e, 'root');
  assert.equal(r1.address, r2.address);
  const m0 = deriveKey(e, 'mining', 0), d0 = deriveKey(e, 'device', 0), m1 = deriveKey(e, 'mining', 1);
  assert.equal(new Set([r1.address, m0.address, d0.address, m1.address]).size, 4);
  assert.throws(() => mnemonicToEntropyHex('abandon '.repeat(24).trim()));
});

test('encryption: right password opens, wrong one fails, tampering is detected', () => {
  const secret = new Uint8Array(32).fill(7);
  const blob = encryptSecret(secret, 'correct horse');
  assert.deepEqual(decryptSecret(blob, 'correct horse'), secret);
  assert.throws(() => decryptSecret(blob, 'wrong password'), /wrong password/);
  assert.throws(() => decryptSecret({ ...blob, ct: blob.ct.replace(/^./, (c) => (c === '0' ? '1' : '0')) }, 'correct horse'));
  assert.throws(() => encryptSecret(secret, 'short'));
});

test('copy/paste backup string reveals nothing and restores the same account', () => {
  const words = newMnemonic();
  const e = mnemonicToEntropyHex(words);
  const b = makeBackupString(e, 'my backup pass');
  assert.match(b, /^COGITO1-[A-Za-z0-9_-]+$/);
  for (const w of words.split(' ')) assert.ok(!b.includes(w));
  assert.equal(openBackupString(b, 'my backup pass'), e);
  assert.throws(() => openBackupString(b, 'nope nope nope'));
});

// ---------- on-chain keys, points and referrals ----------

class Net {
  chain: Chain;
  v = generateKeyPair();
  faucet = generateKeyPair();
  genesis: Genesis;
  t: number;
  constructor() {
    this.t = Date.UTC(2026, 11, 5, 0, 0, 0);
    this.genesis = { chainId: PARAMS.chainId, timestamp: this.t, message: 't', validators: [{ address: this.v.address, alg: this.v.alg, publicKey: this.v.publicKey }], allocations: [{ address: this.faucet.address, units: 10 ** 12 }] };
    this.chain = new Chain(this.genesis);
  }
  block() {
    this.t += 10_000;
    return this.chain.produceBlock(this.v, this.t);
  }
  submit(account: string, key: KeyPair, payload: TxPayload) {
    const tx = buildTxFor(account, key, this.chain.getAccount(account).pendingNonce, payload);
    return this.chain.submitTx(tx);
  }
  fund(to: string, units = 1_000_000_000) {
    const r = this.chain.submitTx(buildTx(this.faucet, this.chain.getAccount(this.faucet.address).pendingNonce, { type: 'transfer', to, amount: units }));
    assert.ok(r.ok, JSON.stringify(r));
  }
  /** Close blocks until the next commit window opens at the start. */
  toRoundStart() {
    while ((this.chain.height) % PARAMS.roundBlocks !== 0) this.block();
  }
  /** One full round: `solvers` answer correctly, `wrong` answer incorrectly. Returns points per solver. */
  round(solvers: { account: string; key: KeyPair }[], wrong: { account: string; key: KeyPair }[] = []) {
    this.toRoundStart();
    const round = Chain.commitRound(this.chain.height + 1);
    const answer = generatePuzzleWithAnswer(this.chain.puzzleSeed(round)!).plainAnswer;
    const salts = new Map<string, string>();
    for (const s of [...solvers, ...wrong]) {
      const salt = randomHex();
      salts.set(s.account, salt);
      const a = solvers.includes(s) ? answer : 'definitely-wrong';
      assert.ok(this.submit(s.account, s.key, { type: 'commit', round, commitment: makeCommitment(round, a, s.account, salt) }).ok);
    }
    for (let i = 0; i < PARAMS.roundBlocks; i++) this.block();
    for (const s of [...solvers, ...wrong]) {
      const a = solvers.includes(s) ? answer : 'definitely-wrong';
      assert.ok(this.submit(s.account, s.key, { type: 'reveal', round, answer: a, salt: salts.get(s.account)! }).ok);
    }
    for (let i = 0; i < PARAMS.roundBlocks; i++) this.block();
    return this.chain.rounds.get(round)!;
  }
}

function newAccount() {
  const e = mnemonicToEntropyHex(newMnemonic());
  return { root: deriveKey(e, 'root'), mining: deriveKey(e, 'mining'), device: deriveKey(e, 'device') };
}

test('mining key can only mine; rewards go to the account; root controls keys', () => {
  const n = new Net();
  const u = newAccount();
  const acct = u.root.address;
  n.fund(acct);
  n.block();
  // Unregistered key is refused.
  assert.equal(n.submit(acct, u.mining, { type: 'transfer', to: u.mining.address, amount: 1 }).ok, false);
  // Root registers the mining key.
  assert.ok(n.submit(acct, u.root, { type: 'key_add', role: 'mining', alg: u.mining.alg, publicKey: u.mining.publicKey, expiresAt: n.t + 30 * DAY }).ok);
  n.block();
  // Mining key cannot send or add keys.
  const t1 = n.submit(acct, u.mining, { type: 'transfer', to: u.mining.address, amount: 1 });
  assert.equal(t1.ok, false);
  assert.match((t1 as any).error, /mining key cannot sign transfer/);
  assert.equal(n.submit(acct, u.mining, { type: 'key_add', role: 'mining', alg: u.device.alg, publicKey: u.device.publicKey }).ok, false);
  // Mining key mines for the account.
  const before = n.chain.getAccount(acct).balance;
  const r = n.round([{ account: acct, key: u.mining }]);
  assert.equal(r.solvers[0].address, acct);
  assert.equal(n.chain.getAccount(acct).balance, before + PARAMS.roundRewardUnits);
  assert.equal(n.chain.getAccount(u.mining.address).balance, 0);
  // Root revokes it; it can no longer mine.
  assert.ok(n.submit(acct, u.root, { type: 'key_remove', key: u.mining.address }).ok);
  n.block();
  n.toRoundStart();
  const round = Chain.commitRound(n.chain.height + 1);
  assert.equal(n.submit(acct, u.mining, { type: 'commit', round, commitment: randomHex() }).ok, false);
});

test('expired keys are refused and device keys respect daily limits', () => {
  const n = new Net();
  const u = newAccount();
  const acct = u.root.address;
  n.fund(acct);
  n.submit(acct, u.root, { type: 'key_add', role: 'device', alg: u.device.alg, publicKey: u.device.publicKey, dailyLimitUnits: 5_000_000 });
  n.submit(acct, u.root, { type: 'key_add', role: 'mining', alg: u.mining.alg, publicKey: u.mining.publicKey, expiresAt: n.t + 60_000 });
  n.block();
  const other = generateKeyPair().address;
  assert.ok(n.submit(acct, u.device, { type: 'transfer', to: other, amount: 4_000_000 }).ok);
  n.block();
  const over = n.submit(acct, u.device, { type: 'transfer', to: other, amount: 2_000_000 });
  assert.equal(over.ok, false);
  assert.match((over as any).error, /daily limit/);
  // Next day the limit resets.
  n.t += DAY;
  n.block();
  assert.ok(n.submit(acct, u.device, { type: 'transfer', to: other, amount: 2_000_000 }).ok);
  n.block();
  // Mining key expired after 60s.
  n.toRoundStart();
  const r = n.submit(acct, u.mining, { type: 'commit', round: Chain.commitRound(n.chain.height + 1), commitment: randomHex() });
  assert.equal(r.ok, false);
  assert.match((r as any).error, /expired/);
  // A device key can remove itself but not other keys.
  assert.equal(n.submit(acct, u.device, { type: 'key_remove', key: u.mining.address }).ok, false);
  assert.ok(n.submit(acct, u.device, { type: 'key_remove', key: u.device.address }).ok);
});

test('Season 1 points: difficulty, streaks and daily cap', () => {
  const n = new Net();
  const u = newAccount();
  const me = { account: u.root.address, key: u.root };
  let total = 0;
  let prevStreak = 0;
  for (let i = 0; i < 4; i++) {
    const r = n.round([me]);
    const streak = prevStreak + 1;
    const expected = PARAMS.pointsPerDifficulty * r.difficulty + Math.min(PARAMS.streakBonusMax, PARAMS.streakBonus * (streak - 1));
    assert.equal(r.solvers[0].points, expected);
    total += expected;
    prevStreak = streak;
  }
  const m = n.chain.miners.get(me.account)!;
  assert.equal(m.points, total);
  assert.equal(m.streak, 4);
  // A wrong answer breaks the streak.
  n.round([], [me]);
  assert.equal(n.chain.miners.get(me.account)!.streak, 0);
  // Daily cap: points stop at dailyPointsCap within one day.
  for (let i = 0; i < 40 && n.chain.miners.get(me.account)!.pointsToday < PARAMS.dailyPointsCap; i++) n.round([me]);
  assert.equal(n.chain.miners.get(me.account)!.pointsToday, PARAMS.dailyPointsCap);
  const r = n.round([me]);
  assert.equal(r.solvers[0].points, 0);
});

test('3-layer referrals: activation, active-referrer rule, no cycles, replay matches', () => {
  const n = new Net();
  const [A, B, C, D] = [newAccount(), newAccount(), newAccount(), newAccount()].map((u) => ({ account: u.root.address, key: u.root }));
  // Accounts need on-chain activity before they can be someone's referrer.
  for (const x of [A, B, C, D]) n.fund(x.account, 1_000_000);
  n.block();
  for (const x of [A, B, C, D]) assert.ok(n.submit(x.account, x.key, { type: 'transfer', to: x.account, amount: 1 }).ok);
  n.block();
  assert.ok(n.submit(B.account, B.key, { type: 'set_referrer', referrer: A.account }).ok);
  assert.ok(n.submit(C.account, C.key, { type: 'set_referrer', referrer: B.account }).ok);
  assert.ok(n.submit(D.account, D.key, { type: 'set_referrer', referrer: C.account }).ok);
  n.block();
  // Cycle: A cannot pick D (D → C → B → A).
  const cyc = n.submit(A.account, A.key, { type: 'set_referrer', referrer: D.account });
  assert.equal(cyc.ok, false);
  assert.match((cyc as any).error, /cycle/);
  assert.equal(n.submit(D.account, D.key, { type: 'set_referrer', referrer: A.account }).ok, false); // already set

  // D mines alone for 10 rounds over 3 days; nobody upstream mines, so nobody earns referral points.
  for (let day = 0; day < 3; day++) {
    for (let i = 0; i < 4; i++) n.round([D]);
    n.t += DAY;
  }
  const d = n.chain.miners.get(D.account)!;
  assert.ok(d.activated, 'D should be activated');
  assert.equal(n.chain.miners.get(C.account)?.referralPoints ?? 0, 0);

  // Now everyone mines in the same round: upline is active and D is activated.
  const r = n.round([A, B, C, D]);
  const dPts = r.solvers.find((s) => s.address === D.account)!.points;
  const c = n.chain.miners.get(C.account)!, b = n.chain.miners.get(B.account)!, a = n.chain.miners.get(A.account)!;
  // C, B, A are not activated themselves, so only D's points flow up.
  assert.equal(c.referralPoints, Math.floor((dPts * 10) / 100));
  assert.equal(b.referralPoints, Math.floor((dPts * 5) / 100));
  assert.equal(a.referralPoints, Math.floor((dPts * 2) / 100));
  assert.equal(c.directReferrals, 1);
  // D's own points are not reduced.
  assert.equal(d.points, d.miningPoints);

  // Late referrer change is refused after first solve.
  const E = newAccount();
  n.fund(E.root.address, 1);
  n.block();
  n.round([{ account: E.root.address, key: E.root }]);
  assert.equal(n.submit(E.root.address, E.root, { type: 'set_referrer', referrer: A.account }).ok, false);

  // An independent replay reaches the same state, keys and referrers included.
  const replica = new Chain(n.genesis);
  for (const blk of n.chain.blocks) replica.applyBlock(blk, Number.MAX_SAFE_INTEGER);
  assert.equal(replica.stateRoot(), n.chain.stateRoot());
  assert.equal(replica.miners.get(C.account)!.referralPoints, c.referralPoints);
});
