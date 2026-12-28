// Fixes from the Dec 2026 audit and red-team review: all-or-nothing blocks, one validator only,
// an indexed mempool, trusted client IPs, hub sign-ups kept off disk until authorised, strict keystores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net, newAccount } from './helpers.ts';
import { Chain, type Block } from '../src/core/chain.ts';
import { canonicalJson, generateKeyPair, randomHex, sha3Hex, sign, utf8ToBytes } from '../src/core/crypto.ts';
import { buildTx, txHash, type Tx } from '../src/core/tx.ts';
import { clientIpFrom, rateKey, type ClientIpConfig } from '../src/node/clientip.ts';
import { Hub } from '../src/node/hub.ts';
import { decryptSecret, encryptSecret } from '../src/core/keys.ts';

/** A block signed by the real validator but with contents we choose (what a buggy or malicious validator could send). */
function craftBlock(net: Net, follower: Chain, txs: Tx[], stateRoot: string, timestamp = follower.tipTimestamp + 1000): Block {
  const height = follower.height + 1;
  const header = { height, prevHash: follower.tipHash, timestamp, proposer: net.v.address, txRoot: sha3Hex(txs.map(txHash).join('')), stateRoot };
  const bytes = utf8ToBytes(`COGITO_BLOCK_V1|${canonicalJson(header)}`);
  return { ...header, txs, hash: sha3Hex(bytes), signature: sign(net.v.alg, net.v.secretKey, bytes) };
}

test('a block that fails halfway changes nothing (all-or-nothing), and the good block still applies', () => {
  const net = new Net();
  const follower = new Chain(net.genesis);
  const alice = generateKeyPair();
  const good = buildTx(net.faucet, 0, { type: 'transfer', to: alice.address, amount: 5_000_000 }, net.chain.genesisHash);
  const badNonce = buildTx(net.faucet, 7, { type: 'transfer', to: alice.address, amount: 1 }, net.chain.genesisHash);
  const rootBefore = follower.stateRoot();
  // Valid first tx, invalid second tx.
  assert.throws(() => follower.applyBlock(craftBlock(net, follower, [good, badNonce], 'f'.repeat(64))), /invalid tx/);
  assert.equal(follower.stateRoot(), rootBefore, 'no partial state left behind');
  assert.equal(follower.getAccount(alice.address).balance, 0);
  assert.equal(follower.getAccount(net.faucet.address).nonce, 0);
  // All txs valid but a wrong stateRoot: also rolled back.
  assert.throws(() => follower.applyBlock(craftBlock(net, follower, [good], 'f'.repeat(64))), /stateRoot mismatch/);
  assert.equal(follower.stateRoot(), rootBefore);
  // The real chain's block applies cleanly afterwards.
  net.chain.submitTx(good);
  const real = net.block();
  follower.applyBlock(real);
  assert.equal(follower.stateRoot(), net.chain.stateRoot());
  assert.equal(follower.getAccount(alice.address).balance, 5_000_000);
});

test('a genesis with more than one validator is refused until multi-validator consensus exists', () => {
  const net = new Net();
  const v2 = generateKeyPair();
  const g = { ...net.genesis, validators: [...net.genesis.validators, { address: v2.address, alg: v2.alg, publicKey: v2.publicKey }] };
  assert.throws(() => new Chain(g), /exactly one validator/);
});

test('mempool: duplicate and junk submissions stay cheap however full the mempool is', () => {
  const net = new Net();
  // 300 free commits from fresh keys (what an attacker would flood with).
  net.toRoundStart();
  const round = Chain.commitRound(net.chain.height + 1);
  const txs: Tx[] = [];
  for (let i = 0; i < 300; i++) txs.push(buildTx(generateKeyPair(), 0, { type: 'commit', round, commitment: randomHex() }, net.chain.genesisHash));
  for (const t of txs) assert.ok(net.chain.submitTx(t).ok);
  assert.equal(net.chain.mempool.length, 300);
  const t0 = performance.now();
  for (let i = 0; i < 300; i++) {
    assert.deepEqual(net.chain.submitTx(txs[i]), { ok: false, error: 'duplicate tx' });
    assert.equal(net.chain.submitTx({ junk: true } as unknown as Tx).ok, false);
  }
  const ms = performance.now() - t0;
  // Before the fix one duplicate check at this size took ~170 ms; 600 checks now take well under a second total.
  assert.ok(ms < 1000, `600 rejected submissions took ${ms.toFixed(0)} ms`);
  assert.ok(net.chain.pendingTx(txHash(txs[42])));
  // The block takes them and the index empties with it.
  net.block();
  assert.equal(net.chain.mempool.length, 0);
  assert.equal(net.chain.pendingTx(txHash(txs[42])), undefined);
  assert.equal(net.chain.getAccount(txs[0].from).pendingNonce, 1);
});

test('client IP: headers count only from a trusted proxy; IPv6 is grouped by /64', () => {
  const cfg: ClientIpConfig = { trustProxy: true, trustedProxies: new Set(['10.0.0.5']) };
  // Talking to the node directly: forged headers are ignored.
  assert.equal(clientIpFrom('203.0.113.9', { 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8' }, cfg), '203.0.113.9');
  // Through the local Cloudflare tunnel: Cloudflare's header wins over anything in X-Forwarded-For.
  assert.equal(clientIpFrom('127.0.0.1', { 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8' }, cfg), '5.6.7.8');
  // Through a proxy that only sets X-Forwarded-For: the last entry (the one the proxy appended).
  assert.equal(clientIpFrom('::1', { 'x-forwarded-for': 'forged, 9.9.9.9' }, cfg), '9.9.9.9');
  assert.equal(clientIpFrom('10.0.0.5', { 'x-forwarded-for': '9.9.9.9' }, cfg), '9.9.9.9');
  assert.equal(clientIpFrom('::ffff:198.51.100.7', {}, cfg), '198.51.100.7');
  // Every address in one IPv6 /64 shares one limit.
  assert.equal(rateKey('2001:db8:1:2::abcd'), '2001:db8:1:2::/64');
  assert.equal(rateKey('2001:0db8:0001:0002:ffff:1:2:3'), '2001:db8:1:2::/64');
  assert.equal(rateKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(clientIpFrom('127.0.0.1', { 'cf-connecting-ip': '2001:db8:1:2:dead:beef:0:1' }, cfg), '2001:db8:1:2::/64');
  assert.equal(rateKey('2001:db8:1:2::/64'), '2001:db8:1:2::/64'); // forwarded by a follower
  // COGITO_TRUST_PROXY=0: never trust headers.
  assert.equal(clientIpFrom('127.0.0.1', { 'cf-connecting-ip': '5.6.7.8' }, { trustProxy: false, trustedProxies: new Set() }), '127.0.0.1');
});

test('hub: sign-ups stay in memory until the key is authorised on-chain', () => {
  const net = new Net();
  const dir = mkdtempSync(join(tmpdir(), 'cogito-hub-pending-'));
  const hub = new Hub(net.chain, dir, (tx) => net.chain.submitTx(tx));
  const root = generateKeyPair();
  for (let i = 0; i < 50; i++) hub.join(generateKeyPair().address); // a small sign-up flood
  const j = hub.join(root.address);
  assert.equal(existsSync(join(dir, 'hub.json')), false, 'nothing written for unauthorised sign-ups');
  assert.equal(hub.users, 0, 'pending sign-ups do not count against the hub limit');
  assert.ok(hub.user(j.token), 'the pending token still works for the mining page');
  assert.ok(net.submit(root.address, root, { type: 'key_add', role: 'mining', alg: 'ML-DSA-87', publicKey: j.mining.publicKey, expiresAt: Date.now() + 86_400_000 }).ok);
  net.block();
  hub.tick();
  assert.equal(hub.users, 1, 'promoted once authorised');
  assert.ok(existsSync(join(dir, 'hub.json')));
  assert.equal(hub.readiness(j.token).ready, true);
});

test('keystore: tampered scrypt settings are refused instantly', () => {
  const blob = encryptSecret(new Uint8Array(32).fill(7), 'correct horse');
  assert.deepEqual([...decryptSecret(blob, 'correct horse')], [...new Uint8Array(32).fill(7)]);
  const t0 = performance.now();
  assert.throws(() => decryptSecret({ ...blob, p: 1_000_000 }, 'correct horse'), /unexpected keystore settings/);
  assert.throws(() => decryptSecret({ ...blob, N: 2 ** 30 }, 'correct horse'), /unexpected keystore settings/);
  assert.throws(() => decryptSecret({ ...blob, salt: 'zz' }, 'correct horse'), /damaged keystore/);
  assert.ok(performance.now() - t0 < 100);
  assert.throws(() => decryptSecret(blob, 'wrong password'), /wrong password/);
});

test('a refused block undoes a settled round completely: points, ledgers, rounds and history', () => {
  const net = new Net();
  const follower = new Chain(net.genesis);
  const [a, b] = [newAccount(), newAccount()];
  for (const x of [a, b]) net.fund(x.root.address, 5_000_000);
  const sync = () => { while (follower.height < net.chain.height) follower.applyBlock(net.chain.getBlock(follower.height + 1)!); };
  for (let i = 0; i < 3; i++) net.round([{ account: a.root.address, key: a.root }, { account: b.root.address, key: b.root }]);
  sync();
  const PRIVATE = ['accounts', 'commits', 'reveals', 'rounds', 'miners', 'agents', 'accountTxs', 'names', 'ledgers', 'referralFrom', 'referralCarry', 'minedUnits', 'selfStakes', 'validators', 'teams'];
  const all = (c: Chain) => structuredClone(Object.fromEntries(PRIVATE.map((k) => [k, (c as unknown as Record<string, unknown>)[k]])));
  let settled = 0;
  const ends = net.chain.height;
  net.round([{ account: a.root.address, key: a.root }, { account: b.root.address, key: b.root }]);
  for (let h = ends + 1; h <= net.chain.height; h++) {
    const block = net.chain.getBlock(h)!;
    const before = all(follower);
    const rounds = follower.rounds.size;
    assert.throws(() => follower.applyBlock(craftBlock(net, follower, block.txs, 'f'.repeat(64), block.timestamp)), /stateRoot mismatch/);
    assert.deepEqual(all(follower), before);
    follower.applyBlock(block);
    settled += follower.rounds.size - rounds;
  }
  assert.ok(settled > 0, 'a round settled during the test');
  assert.deepEqual(all(follower), all(net.chain));
});
