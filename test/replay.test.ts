import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair } from '../src/core/crypto.ts';
import { buildTx, checkTxStateless } from '../src/core/tx.ts';
import { GENESIS_MISMATCH } from '../src/core/chain.ts';
import { Net } from './helpers.ts';

test('replay protection: a tx signed for one chain is refused on a reset or different chain', () => {
  const alice = generateKeyPair();
  const bob = generateKeyPair();
  // The "old" testnet: alice is funded and signs a transfer with nonce 0.
  const oldNet = new Net();
  oldNet.fund(alice.address);
  oldNet.block();
  const oldTx = buildTx(alice, 0, { type: 'transfer', to: bob.address, amount: 5 }, oldNet.chain.genesisHash);
  assert.ok(oldNet.chain.submitTx(oldTx).ok);

  // After a reset the same keys exist and nonces restart at 0, but the genesis differs.
  const newNet = new Net();
  newNet.fund(alice.address);
  newNet.block();
  assert.notEqual(newNet.chain.genesisHash, oldNet.chain.genesisHash);
  const r = newNet.chain.submitTx(oldTx);
  assert.equal(r.ok, false);
  assert.equal((r as any).error, GENESIS_MISMATCH);

  // Relabelling the old tx with the new genesis breaks its signature.
  assert.equal(checkTxStateless({ ...oldTx, genesis: newNet.chain.genesisHash }), 'invalid signature');
  // A tx with no genesis at all (pre-fix wallet) is refused with a clear message.
  const { genesis: _g, ...legacy } = oldTx;
  assert.match(checkTxStateless(legacy as any) ?? '', /genesis/);

  // Even if the old tx is forced straight into the new chain's mempool, block building skips it
  // (followers run the same check when applying blocks).
  newNet.chain.mempool.push(oldTx);
  const b = newNet.block();
  assert.equal(b.txs.length, 0);
  assert.equal(newNet.chain.getAccount(bob.address).balance, 0);
});

test('double spending: the same tx or the same nonce can only be used once', () => {
  const n = new Net();
  const alice = generateKeyPair();
  const bob = generateKeyPair();
  const carol = generateKeyPair();
  n.fund(alice.address, 100);
  n.block();
  const G = n.chain.genesisHash;
  const toBob = buildTx(alice, 0, { type: 'transfer', to: bob.address, amount: 100 }, G);
  assert.ok(n.chain.submitTx(toBob).ok);
  // Same tx again: duplicate.
  assert.match((n.chain.submitTx(toBob) as any).error, /duplicate/);
  // Same coins, same nonce, different recipient: refused.
  const toCarol = buildTx(alice, 0, { type: 'transfer', to: carol.address, amount: 100 }, G);
  assert.match((n.chain.submitTx(toCarol) as any).error, /nonce/);
  // Next nonce, but the coins are already committed to bob: refused.
  const again = buildTx(alice, 1, { type: 'transfer', to: carol.address, amount: 100 }, G);
  assert.match((n.chain.submitTx(again) as any).error, /insufficient/);
  n.block();
  assert.equal(n.chain.getAccount(bob.address).balance, 100);
  assert.equal(n.chain.getAccount(carol.address).balance, 0);
  // After inclusion the old tx can never be replayed.
  assert.equal(n.chain.submitTx(toBob).ok, false);
});
