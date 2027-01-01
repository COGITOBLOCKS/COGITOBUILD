// The erasure code and Merkle tree behind the miner history store.
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { decode, encodeParity, gfInv, gfMul } from '../src/core/erasure.ts';
import { leafHash, merkleLevels, merklePath, merkleRoot, merkleVerify } from '../src/core/merkle.ts';

test('GF(256): every non-zero byte has an inverse', () => {
  for (let a = 1; a < 256; a++) assert.equal(gfMul(a, gfInv(a)), 1);
  assert.equal(gfMul(0, 7), 0);
});

test('any half of the pieces rebuilds the data', () => {
  const k = 16;
  const data = Array.from({ length: k }, () => new Uint8Array(randomBytes(300)));
  const all = [...data, ...encodeParity(data)];
  for (let trial = 0; trial < 20; trial++) {
    // Keep a random k of the 2k pieces.
    const keep = new Set<number>();
    while (keep.size < k) keep.add(Math.floor(Math.random() * 2 * k));
    const pieces = all.map((p, i) => (keep.has(i) ? p : undefined));
    assert.deepEqual(decode(pieces, k), data);
  }
  // Only parity pieces, and fewer than half.
  assert.deepEqual(decode(all.map((p, i) => (i >= k ? p : undefined)), k), data);
  assert.throws(() => decode(all.map((p, i) => (i < k - 1 ? p : undefined)), k), /need 16 pieces/);
});

test('Merkle paths prove a leaf and its place, for every tree size', () => {
  for (const n of [1, 2, 3, 5, 8, 13, 100]) {
    const leaves = Array.from({ length: n }, (_, i) => leafHash(new Uint8Array([i, i + 1])));
    const levels = merkleLevels(leaves);
    const root = merkleRoot(levels);
    for (let i = 0; i < n; i++) {
      const path = merklePath(levels, i);
      assert.ok(merkleVerify(root, leaves[i], i, n, path), `n=${n} i=${i}`);
      if (n > 1) assert.ok(!merkleVerify(root, leaves[i], (i + 1) % n, n, path), 'wrong place');
      assert.ok(!merkleVerify(root, leafHash(new Uint8Array([99])), i, n, path), 'wrong leaf');
    }
  }
});
