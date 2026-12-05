import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, randomHex } from '../src/core/crypto.ts';
import { buildTx, buildTxFor, makeCommitment, checkTxStateless } from '../src/core/tx.ts';
import { Chain } from '../src/core/chain.ts';
import { Net } from './helpers.ts';

test('public key once: first tx carries it, later txs name the key and are ~5 KB smaller', () => {
  const n = new Net();
  const G = n.chain.genesisHash;
  const alice = generateKeyPair();
  const bob = generateKeyPair();
  n.fund(alice.address, 1_000);
  n.block();

  // Before the chain knows alice's key, a key-less tx is refused with a clear message.
  const early = buildTx(alice, 0, { type: 'transfer', to: bob.address, amount: 1 }, G, { keyKnown: true });
  assert.match((n.chain.submitTx(early) as any).error, /include publicKey/);
  assert.equal(n.chain.getAccount(alice.address).rootKeyKnown, false);

  // First tx with the key: accepted, and the chain remembers it.
  const first = buildTx(alice, 0, { type: 'transfer', to: bob.address, amount: 1 }, G);
  assert.ok(n.chain.submitTx(first).ok);
  n.block();
  assert.equal(n.chain.getAccount(alice.address).rootKeyKnown, true);

  // Later txs leave the key out.
  const later = buildTx(alice, 1, { type: 'transfer', to: bob.address, amount: 2 }, G, { keyKnown: true });
  assert.equal(later.publicKey, undefined);
  assert.equal(checkTxStateless(later), null);
  assert.ok(n.chain.submitTx(later).ok);
  n.block();
  assert.equal(n.chain.getAccount(bob.address).balance, 3);
  const saved = JSON.stringify(first).length - JSON.stringify(later).length;
  assert.ok(saved > 5_000, `saved ${saved} bytes`);

  // A forged key-less tx (signed by someone else) fails against the stored key.
  const mallory = generateKeyPair();
  const forged = { ...buildTx(mallory, 2, { type: 'transfer', to: mallory.address, amount: 500 }, G, { keyKnown: true }), from: alice.address };
  assert.equal((n.chain.submitTx(forged) as any).error, 'invalid signature');

  // Giving both a key and a signer is malformed.
  assert.match(checkTxStateless({ ...first, signer: alice.address }) ?? '', /either publicKey or signer/);

  // Followers replay to the same state, root keys included.
  const replica = new Chain(n.genesis);
  for (const b of n.chain.blocks) replica.applyBlock(b, Number.MAX_SAFE_INTEGER);
  assert.equal(replica.stateRoot(), n.chain.stateRoot());
});

test('public key once: registered keys sign by reference and keep their role limits', () => {
  const n = new Net();
  const G = n.chain.genesisHash;
  const root = generateKeyPair();
  const mk = generateKeyPair();
  n.fund(root.address, 1_000);
  n.block();
  assert.ok(n.chain.submitTx(buildTx(root, 0, { type: 'key_add', role: 'mining', alg: mk.alg, publicKey: mk.publicKey }, G)).ok);
  n.block();

  // The mining key commits by reference (no public key attached)...
  n.toRoundStart();
  const round = Chain.commitRound(n.chain.height + 1);
  const commit = buildTxFor(root.address, mk, 1, { type: 'commit', round, commitment: makeCommitment(round, 'x', root.address, randomHex()) }, G, { keyKnown: true });
  assert.equal(commit.signer, mk.address);
  assert.ok(n.chain.submitTx(commit).ok, JSON.stringify(n.chain.submitTx(commit)));
  n.block();
  // ...but still can't send money.
  const steal = buildTxFor(root.address, mk, 2, { type: 'transfer', to: mk.address, amount: 10 }, G, { keyKnown: true });
  assert.match((n.chain.submitTx(steal) as any).error, /mining key cannot sign transfer/);

  // A key that was never registered can't sign by reference.
  const stranger = generateKeyPair();
  const bad = buildTxFor(root.address, stranger, 2, { type: 'commit', round, commitment: randomHex() }, G, { keyKnown: true });
  assert.match((n.chain.submitTx(bad) as any).error, /not authorised/);

  // Once removed, the key can't sign by reference either.
  assert.ok(n.chain.submitTx(buildTx(root, 2, { type: 'key_remove', key: mk.address }, G, { keyKnown: true })).ok);
  n.block();
  const after = buildTxFor(root.address, mk, 3, { type: 'commit', round: round + 5, commitment: randomHex() }, G, { keyKnown: true });
  assert.match((n.chain.submitTx(after) as any).error, /not authorised/);
});
