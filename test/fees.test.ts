// PARAMS.fees: a fee per byte (burned), a byte cap per block, memos counted in bytes. Off until its height.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { Chain } from '../src/core/chain.ts';
import { generateKeyPair } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { buildTx, txFeeBytes, txFeeUnits } from '../src/core/tx.ts';
import { DAY, Net } from './helpers.ts';

const F = PARAMS.fees as { fromHeight: number; unitsPerByte: number; maxBlockBytes: number; maxMemoBytes: number };
const real = { ...F };
afterEach(() => Object.assign(F, real));

const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Math.max(net.t, Date.now()) + DAY); return f; };

test('on the public testnet it starts after block 124,948: before that, no fee and no byte cap', () => {
  assert.equal(real.fromHeight, 124_948);
  const net = new Net();
  const a = generateKeyPair();
  net.fund(a.address, 1_000);
  net.block();
  assert.equal(net.chain.getAccount(a.address).balance, 1_000);
});

test('the sender pays for its bytes: the first transaction with its public key, later ones far less; receiving is free', () => {
  F.fromHeight = 0;
  const net = new Net();
  const a = generateKeyPair();
  const b = generateKeyPair();
  const faucetBefore = net.chain.getAccount(net.faucet.address).balance;
  const t0 = buildTx(net.faucet, 0, { type: 'transfer', to: a.address, amount: 1_000_000 }, net.chain.genesisHash);
  assert.ok(net.chain.submitTx(t0).ok);
  net.block();
  // The receiver got it all; the sender paid the amount and its fee.
  assert.equal(net.chain.getAccount(a.address).balance, 1_000_000);
  assert.equal(net.chain.getAccount(net.faucet.address).balance, faucetBefore - 1_000_000 - txFeeUnits(t0));
  const first = buildTx(a, 0, { type: 'transfer', to: b.address, amount: 1_000 }, net.chain.genesisHash);
  assert.ok(net.chain.submitTx(first).ok);
  net.block();
  const later = buildTx(a, 1, { type: 'transfer', to: b.address, amount: 1_000 }, net.chain.genesisHash, { keyKnown: true });
  assert.ok(net.chain.submitTx(later).ok);
  net.block();
  assert.ok(txFeeBytes(first) > 5_000 && txFeeBytes(later) < 800, `${txFeeBytes(first)} and ${txFeeBytes(later)} bytes`);
  assert.equal(net.chain.getAccount(a.address).balance, 1_000_000 - 2_000 - txFeeUnits(first) - txFeeUnits(later));
  assert.equal(net.chain.getAccount(b.address).balance, 2_000);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('not enough for the fee, or for the amount and the fee together, is refused', () => {
  F.fromHeight = 0;
  const net = new Net();
  const a = generateKeyPair();
  net.fund(a.address, 100);
  net.block();
  const r = net.chain.submitTx(buildTx(a, 0, { type: 'transfer', to: net.faucet.address, amount: 1 }, net.chain.genesisHash));
  assert.ok(!r.ok && /fee/.test(r.error), JSON.stringify(r));
  // With pending transactions, what they will spend counts too.
  const rich = generateKeyPair();
  net.fund(rich.address, 100_000);
  net.block();
  const one = buildTx(rich, 0, { type: 'transfer', to: a.address, amount: 50_000 }, net.chain.genesisHash);
  assert.ok(net.chain.submitTx(one).ok);
  const left = 100_000 - 50_000 - txFeeUnits(one);
  const two = buildTx(rich, 1, { type: 'transfer', to: a.address, amount: left }, net.chain.genesisHash);
  const r2 = net.chain.submitTx(two);
  assert.ok(!r2.ok && /fee/.test(r2.error), JSON.stringify(r2));
});

test('a block holds at most maxBlockBytes; the rest waits for the next block', () => {
  F.fromHeight = 0;
  const net = new Net();
  const keys = Array.from({ length: 6 }, () => generateKeyPair());
  for (const k of keys) net.fund(k.address, 1_000_000);
  net.block();
  const txs = keys.map((k) => buildTx(k, 0, { type: 'transfer', to: net.faucet.address, amount: 1 }, net.chain.genesisHash));
  F.maxBlockBytes = txFeeBytes(txs[0]) * 3 + 10;
  for (const t of txs) assert.ok(net.chain.submitTx(t).ok);
  assert.equal(net.block().txs.length, 3);
  assert.equal(net.block().txs.length, 3);
  // A block over the cap is refused by other nodes.
  F.maxBlockBytes = real.maxBlockBytes;
  const f = replay(net);
  const g = new Chain(net.genesis);
  g.applyBlock(structuredClone(net.chain.blocks[0]));
  F.maxBlockBytes = txFeeBytes(txs[0]) * 2;
  assert.throws(() => g.applyBlock(structuredClone(net.chain.blocks[1])), /bytes of transactions/);
  assert.equal(f.height, 3);
});

test('memos are counted in bytes', () => {
  F.fromHeight = 0;
  const net = new Net();
  const a = generateKeyPair();
  net.fund(a.address, 1_000_000);
  net.block();
  const long = buildTx(a, 0, { type: 'transfer', to: net.faucet.address, amount: 1, memo: 'é'.repeat(40) }, net.chain.genesisHash);
  const r = net.chain.submitTx(long);
  assert.ok(!r.ok && /memo longer than 64 bytes/.test(r.error), JSON.stringify(r));
  assert.ok(net.chain.submitTx(buildTx(a, 0, { type: 'transfer', to: net.faucet.address, amount: 1, memo: 'e'.repeat(64) }, net.chain.genesisHash)).ok);
});

test('per-address limit in the waiting pool still holds', () => {
  F.fromHeight = 0;
  const net = new Net();
  const a = generateKeyPair();
  net.fund(a.address, 1_000_000);
  net.block();
  for (let i = 0; i < PARAMS.maxPendingPerAccount; i++) assert.ok(net.chain.submitTx(buildTx(a, i, { type: 'transfer', to: net.faucet.address, amount: 1 }, net.chain.genesisHash)).ok);
  const r = net.chain.submitTx(buildTx(a, PARAMS.maxPendingPerAccount, { type: 'transfer', to: net.faucet.address, amount: 1 }, net.chain.genesisHash));
  assert.ok(!r.ok && /too many pending/.test(r.error));
});
