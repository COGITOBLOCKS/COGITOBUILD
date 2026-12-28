// Re-loading a node's own saved chain: the fast "trusted" path and OpenSSL hashing must give exactly
// the state a full check gives, and must still refuse a broken file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, getHashes } from 'node:crypto';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { generateKeyPair, sha3Hex, setSha3Backend } from '../src/core/crypto.ts';
import { selfTest } from '../src/core/native-sha3.ts';
import { Chain, type Block } from '../src/core/chain.ts';
import { Net } from './helpers.ts';

function sampleChain(): { net: Net; blocks: Block[] } {
  const net = new Net();
  const users = Array.from({ length: 4 }, () => generateKeyPair());
  const blocks: Block[] = [];
  for (let i = 0; i < 12; i++) {
    for (const u of users) net.fund(u.address, 1_000 + i);
    blocks.push(net.block());
    if (i % 3 === 0) net.submit(users[0].address, users[0], { type: 'transfer', to: users[1].address, amount: 5 });
  }
  return { net, blocks };
}

const reload = (net: Net, blocks: Block[], trusted: (b: Block, i: number) => boolean) => {
  const c = new Chain(net.genesis);
  blocks.forEach((b, i) => c.applyBlock(structuredClone(b), Date.now() + 1e9, { atomic: false, trusted: trusted(b, i) }));
  return c;
};

test('trusted reload rebuilds exactly the same state as a full check', () => {
  const { net, blocks } = sampleChain();
  const full = reload(net, blocks, () => false);
  const fast = reload(net, blocks, (_, i) => i < blocks.length - 1);
  assert.equal(fast.stateRoot(), full.stateRoot());
  assert.equal(fast.stateRoot(), net.chain.stateRoot());
  assert.equal(fast.tipHash, net.chain.tipHash);
});

test('trusted reload still refuses broken files', () => {
  const { net, blocks } = sampleChain();
  // A changed transaction changes txRoot: caught without the block signature.
  const t1 = structuredClone(blocks);
  const withTx = t1.findIndex((b) => b.txs.length);
  (t1[withTx].txs[0].payload as { amount: number }).amount += 1;
  assert.throws(() => reload(net, t1, () => true), /txRoot|signature|invalid tx/);
  // A dropped block breaks the hash links.
  const t2 = blocks.filter((_, i) => i !== 4);
  assert.throws(() => reload(net, t2, () => true), /height|prevHash/);
  // A forged state root on a skipped block is caught by the full check of a later block.
  const t3 = structuredClone(blocks);
  t3[3].stateRoot = 'ff'.repeat(32);
  assert.throws(() => reload(net, t3, (_, i) => i < t3.length - 1), /bad block hash|prevHash|stateRoot/);
});

test('OpenSSL SHA3-256 gives the same hashes as noble', { skip: !getHashes().includes('sha3-256') }, () => {
  assert.ok(selfTest());
  for (const n of [0, 1, 135, 136, 137, 4096, 65_537]) {
    const x = new Uint8Array(n).map((_, i) => (i * 7 + n) & 255);
    assert.equal(createHash('sha3-256').update(x).digest('hex'), Buffer.from(sha3_256(x)).toString('hex'));
  }
  setSha3Backend(null);
  const a = sha3Hex('COGITO|test');
  setSha3Backend((d) => new Uint8Array(createHash('sha3-256').update(d).digest()), 'openssl');
  assert.equal(sha3Hex('COGITO|test'), a);
});
