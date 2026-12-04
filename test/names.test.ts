import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, isAddress, addressProblem, type KeyPair } from '../src/core/crypto.ts';
import { buildTx, buildTxFor, nameProblem, namePriceUnits, type TxPayload } from '../src/core/tx.ts';
import { Chain, type Genesis } from '../src/core/chain.ts';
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

test('claiming, transferring and releasing names', () => {
  const v = generateKeyPair();
  const [alice, bob, carol] = [generateKeyPair(), generateKeyPair(), generateKeyPair()];
  let t = Date.UTC(2026, 11, 5);
  const genesis: Genesis = {
    chainId: PARAMS.chainId, timestamp: t, message: 't',
    validators: [{ address: v.address, alg: v.alg, publicKey: v.publicKey }],
    allocations: [{ address: alice.address, units: 1_000_000_000 }, { address: bob.address, units: 5_000_000 }],
  };
  const chain = new Chain(genesis);
  const block = () => chain.produceBlock(v, (t += 10_000));
  const submit = (k: KeyPair, p: TxPayload) => chain.submitTx(buildTxFor(k.address, k, chain.getAccount(k.address).pendingNonce, p));

  // Claim burns the price.
  assert.ok(submit(alice, { type: 'name_claim', name: 'alice' }).ok);
  block();
  assert.equal(chain.resolveName('alice'), alice.address);
  assert.equal(chain.getAccount(alice.address).balance, 1_000_000_000 - namePriceUnits('alice'));
  assert.equal(chain.burnedUnits, namePriceUnits('alice'));
  // Taken, reserved, too poor.
  assert.match((submit(bob, { type: 'name_claim', name: 'alice' }) as any).error, /taken/);
  assert.match((submit(bob, { type: 'name_claim', name: 'cogito' }) as any).error, /reserved/);
  assert.match((submit(bob, { type: 'name_claim', name: 'bob' }) as any).error, /burns 200/);
  // Max names per account.
  assert.ok(submit(alice, { type: 'name_claim', name: 'alice-two' }).ok);
  assert.ok(submit(alice, { type: 'name_claim', name: 'alice-three' }).ok);
  block();
  assert.match((submit(alice, { type: 'name_claim', name: 'alice-four' }) as any).error, /at most 3/);
  assert.equal(chain.primaryName(alice.address), 'alice');
  // Transfer to carol (who has no balance: receiving is free).
  assert.ok(submit(alice, { type: 'name_transfer', name: 'alice-two', to: carol.address }).ok);
  block();
  assert.equal(chain.resolveName('alice-two'), carol.address);
  assert.equal(chain.primaryName(carol.address), 'alice-two');
  assert.match((submit(bob, { type: 'name_release', name: 'alice-two' }) as any).error, /do not own/);
  // Release frees it for others.
  assert.ok(submit(alice, { type: 'name_release', name: 'alice-three' }).ok);
  block();
  assert.equal(chain.resolveName('alice-three'), null);
  // A mining key cannot claim names.
  const mk = generateKeyPair();
  assert.ok(submit(alice, { type: 'key_add', role: 'mining', alg: mk.alg, publicKey: mk.publicKey }).ok);
  block();
  const r = chain.submitTx(buildTxFor(alice.address, mk, chain.getAccount(alice.address).pendingNonce, { type: 'name_claim', name: 'sneaky' }));
  assert.match((r as any).error, /mining key cannot sign name_claim/);
  // Sending to a typo'd address is refused at the protocol level.
  const typo = bob.address.slice(0, 20) + (bob.address[20] === 'a' ? 'b' : 'a') + bob.address.slice(21);
  assert.equal(chain.submitTx(buildTx(alice, chain.getAccount(alice.address).pendingNonce, { type: 'transfer', to: typo, amount: 1 })).ok, false);
  // Replay agrees, names included.
  const replica = new Chain(genesis);
  for (const b of chain.blocks) replica.applyBlock(b, Number.MAX_SAFE_INTEGER);
  assert.equal(replica.stateRoot(), chain.stateRoot());
  assert.equal(replica.resolveName('alice-two'), carol.address);
  assert.equal(replica.burnedUnits, chain.burnedUnits);
});
