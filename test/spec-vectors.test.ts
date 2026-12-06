// Test vectors published in docs/SPEC.md §12. If one of these changes, the spec (and every
// third-party implementation) is out of date: that is a consensus change, not a refactor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, canonicalJson, sha3Hex } from '../src/core/crypto.ts';
import { makeCommitment, signingBytes, normalizeAnswer } from '../src/core/tx.ts';
import { deriveKey } from '../src/core/keys.ts';
import { genesisHash, type Genesis } from '../src/core/chain.ts';

const A87 = 'cog87_277f050a0046117517849a91a6b320111934a576e89d0637794c2c595376665f_fldj';

test('SPEC §12: addresses and key derivation', () => {
  assert.equal(keyPairFromSeed('00'.repeat(32)).address, A87);
  assert.equal(keyPairFromSeed('00'.repeat(32), 'ML-DSA-65').address, 'cog65_d284e8886bf6bcee8d443b3f386e241975e26be73d9521a3e6760488e27693df_9dlj');
  assert.equal(deriveKey('11'.repeat(32), 'root').address, 'cog87_496899cbff5fa3116f9d5c132d915479e6cc86c968edd6b2ccda4b34bc348ede_4fnj');
  assert.equal(deriveKey('11'.repeat(32), 'mining', 0).address, 'cog87_590bb8d3062483fc06b4f46083fe62b1c70353cf1c2988be901ac0b12f00ef54_a2yw');
});

test('SPEC §12: canonical JSON, answers, commitments, genesis and signing bytes', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: [3, { z: true, y: null }], c: 'x' }, u: undefined }), '{"a":{"c":"x","d":[3,{"y":null,"z":true}]},"b":1}');
  assert.equal(normalizeAnswer('Answer: 1,024.'), '1024');
  assert.equal(makeCommitment(7, ' 1,024. ', A87, 'ab'.repeat(32)), '4d6ee61998295fe2058b08b9330714b424cca4f4c3b52ce02e45867c8266b5ea');
  const g: Genesis = { chainId: 'cogito-testnet-1', timestamp: 0, message: 'vector', validators: [], allocations: [] };
  assert.equal(genesisHash(g), '93b3d13c538403315f7687ed1c06b875329bd4f39d55dbbe9fff923fab1cf16b');
  const sb = signingBytes({ chainId: 'cogito-testnet-1', genesis: 'aa'.repeat(32), from: A87, alg: 'ML-DSA-87', nonce: 0, timestamp: 1765000000000, payload: { type: 'transfer', to: A87, amount: 1_000_000 } });
  assert.equal(sha3Hex(sb), '91393311fb02e0b3dae4c83c68ed72d4c3c7c939a3c811a9cac3a197951ea189');
});
