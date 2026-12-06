import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, isAddress, addressProblem, type KeyPair } from '../src/core/crypto.ts';
import { buildTx, nameProblem, namePriceUnits, type TxPayload } from '../src/core/tx.ts';
import { Net, newAccount } from './helpers.ts';
import { Chain } from '../src/core/chain.ts';
import { PARAMS } from '../src/core/params.ts';

test('addresses: full 256-bit hash plus a checksum that catches typos', () => {
  const k = generateKeyPair();
  assert.match(k.address, /^cog87_[0-9a-f]{64}_[a-z0-9]{4}$/);
  assert.ok(isAddress(k.address));
  // Change one hex character: the checksum must catch it.
  let caught = 0;
  for (let i = 6; i < 70; i++) {
    const c = k.address[i] === 'a' ? 'b' : 'a';
    const typo = k.address.slice(0, i) + c + k.address.slice(i + 1);
    if (!isAddress(typo)) caught++;
  }
  assert.equal(caught, 64);
  // Swap two adjacent characters.
  const swapped = k.address.slice(0, 10) + k.address[11] + k.address[10] + k.address.slice(12);
  if (swapped !== k.address) assert.ok(!isAddress(swapped));
  assert.match(addressProblem(k.address.slice(0, -1) + (k.address.endsWith('q') ? 'p' : 'q'))!, /typo/);
});

test('name rules', () => {
  for (const ok of ['cogito', 'abc', 'cogito-fan', 'a1-b2-c3', 'x'.repeat(20)]) assert.equal(nameProblem(ok), null, ok);
  for (const bad of ['ab', 'x'.repeat(21), 'Cogito', 'cogito.cog', '-abc', 'abc-', 'a--b', 'a_b', 'ü-name', 'cog87abc']) assert.notEqual(nameProblem(bad), null, bad);
  assert.equal(namePriceUnits('abc'), PARAMS.namePriceUnits['3']);
  assert.equal(namePriceUnits('abcd'), PARAMS.namePriceUnits['4']);
  assert.equal(namePriceUnits('abcdefg'), PARAMS.namePriceUnits.default);
});

test('names unlock after 5 correct answers', () => {
  const n = new Net();
  const u = newAccount();
  const me = { account: u.root.address, key: u.root };
  n.fund(me.account);
  n.block();
  for (let i = 0; i < PARAMS.nameClaimMinSolves; i++) {
    const r = n.submit(me.account, me.key, { type: 'name_claim', name: 'thinker' });
    assert.equal(r.ok, false);
    assert.match((r as any).error, new RegExp(`after ${PARAMS.nameClaimMinSolves} correct puzzle answers \\(you have ${i}\\)`));
    n.round([me]);
  }
  assert.ok(n.submit(me.account, me.key, { type: 'name_claim', name: 'thinker' }).ok);
  n.block();
  assert.equal(n.chain.resolveName('thinker'), me.account);
});

test('claiming, transferring and releasing names', () => {
  const n = new Net();
  const [A, B] = [newAccount(), newAccount()];
  const alice = A.root, bob = B.root, carol = generateKeyPair();
  const submit = (k: KeyPair, p: TxPayload) => n.submit(k.address, k, p);
  n.fund(alice.address, 1_000_000_000);
  n.block();
  for (let i = 0; i < PARAMS.nameClaimMinSolves; i++) n.round([{ account: alice.address, key: alice }, { account: bob.address, key: bob }]);
  const startBal = n.chain.getAccount(alice.address).balance;

  // Claim burns the price.
  assert.ok(submit(alice, { type: 'name_claim', name: 'alice' }).ok);
  n.block();
  assert.equal(n.chain.resolveName('alice'), alice.address);
  assert.equal(n.chain.getAccount(alice.address).balance, startBal - namePriceUnits('alice'));
  assert.equal(n.chain.burnedUnits, namePriceUnits('alice'));
  // Taken, reserved, too poor.
  assert.match((submit(bob, { type: 'name_claim', name: 'alice' }) as any).error, /taken/);
  assert.match((submit(bob, { type: 'name_claim', name: 'cogito' }) as any).error, /reserved/);
  const bobBal = n.chain.getAccount(bob.address).balance;
  assert.ok(submit(bob, { type: 'transfer', to: alice.address, amount: bobBal - 1_000_000 }).ok);
  n.block();
  assert.match((submit(bob, { type: 'name_claim', name: 'bob' }) as any).error, /burns 200/);
  // Max names per account.
  assert.ok(submit(alice, { type: 'name_claim', name: 'alice-two' }).ok);
  assert.ok(submit(alice, { type: 'name_claim', name: 'alice-three' }).ok);
  n.block();
  assert.match((submit(alice, { type: 'name_claim', name: 'alice-four' }) as any).error, /at most 3/);
  assert.equal(n.chain.primaryName(alice.address), 'alice');
  // Transfer to carol (no solves, no balance: receiving is still allowed).
  assert.ok(submit(alice, { type: 'name_transfer', name: 'alice-two', to: carol.address }).ok);
  n.block();
  assert.equal(n.chain.resolveName('alice-two'), carol.address);
  assert.equal(n.chain.primaryName(carol.address), 'alice-two');
  assert.match((submit(bob, { type: 'name_release', name: 'alice-two' }) as any).error, /do not own/);
  // Release frees it.
  assert.ok(submit(alice, { type: 'name_release', name: 'alice-three' }).ok);
  n.block();
  assert.equal(n.chain.resolveName('alice-three'), null);
  // A mining key cannot claim names.
  const mk = generateKeyPair();
  assert.ok(submit(alice, { type: 'key_add', role: 'mining', alg: mk.alg, publicKey: mk.publicKey }).ok);
  n.block();
  const r = n.submit(alice.address, mk, { type: 'name_claim', name: 'sneaky' });
  assert.match((r as any).error, /mining key cannot sign name_claim/);
  // Sending to a typo'd address is refused at the protocol level.
  const typo = bob.address.slice(0, 20) + (bob.address[20] === 'a' ? 'b' : 'a') + bob.address.slice(21);
  assert.equal(n.chain.submitTx(buildTx(alice, n.chain.getAccount(alice.address).pendingNonce, { type: 'transfer', to: typo, amount: 1 }, n.chain.genesisHash)).ok, false);
  // Replay agrees, names included.
  const replica = new Chain(n.genesis);
  for (const b of n.chain.blocks) replica.applyBlock(b, Number.MAX_SAFE_INTEGER);
  assert.equal(replica.stateRoot(), n.chain.stateRoot());
  assert.equal(replica.resolveName('alice-two'), carol.address);
  assert.equal(replica.burnedUnits, n.chain.burnedUnits);
});
