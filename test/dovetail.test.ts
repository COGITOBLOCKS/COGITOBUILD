// Dovetail signature proofs (PARAMS.dovetail): off by default; when on, ML-DSA-87 signatures of a block travel as one proof.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { afterEach } from 'node:test';
import { padded, paddedCount, setAggregator, type AggregateRecord, type Aggregator } from '../src/core/aggregate.ts';
import { Chain, computeTxRoot, headerBytes, isAggregated, type Block, type Genesis } from '../src/core/chain.ts';
import { bytesToHex, generateKeyPair, sha3Hex, sign, verify, type KeyPair } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { buildTx, buildTxFor, txHash, type Tx } from '../src/core/tx.ts';
import { defaultDovetailBin, dovetailAggregator, programRevision, useDovetail } from '../src/node/dovetail.ts';
import { verifyChain } from '../src/node/verify-chain.ts';
import { OriginalSignatures } from '../src/node/original-signatures.ts';

const D = PARAMS.dovetail as { fromHeight: number; untilHeight: number; minSignatures: number; versions: { version: number; fromHeight: number; revision: string }[] };
const real = { ...D, versions: D.versions.map((v) => ({ ...v })) };
afterEach(() => {
  Object.assign(D, real, { versions: real.versions.map((v) => ({ ...v })) });
  for (let v = 1; v <= 3; v++) setAggregator(null, v);
});

const statementHash = (records: AggregateRecord[]) => sha3Hex(records.map((r) => bytesToHex(r.publicKey) + ':' + sha3Hex(r.message)).join('|'));

/** Stands in for Dovetail: it checks every signature itself, and its "proof" is a hash of the records it checked. */
function fakeAggregator(log: { proved: number[]; verified: number[] } = { proved: [], verified: [] }): Aggregator {
  return {
    name: 'test double',
    prove(records, signatures) {
      log.proved.push(records.length);
      for (const [i, r] of records.entries()) if (!verify('ML-DSA-87', bytesToHex(r.publicKey), r.message, bytesToHex(signatures[i]))) return null;
      return new TextEncoder().encode(statementHash(records));
    },
    verify(records, proof) {
      log.verified.push(records.length);
      return new TextDecoder().decode(proof) === statementHash(records);
    },
  };
}

class Net {
  t = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  v = generateKeyPair();
  keys: KeyPair[];
  genesis: Genesis;
  chain: Chain;
  constructor(accounts: number) {
    this.keys = Array.from({ length: accounts }, () => generateKeyPair());
    this.genesis = {
      chainId: PARAMS.chainId, timestamp: this.t, message: 'dovetail', validators: [{ address: this.v.address, alg: this.v.alg, publicKey: this.v.publicKey }],
      allocations: this.keys.map((k) => ({ address: k.address, units: 10 ** 9 })),
    };
    this.chain = new Chain(this.genesis);
  }
  /** Every account pays the next one. The first time with its public key, afterwards naming it. */
  payAll(amount = 1_000): Tx[] {
    return this.keys.map((k, i) => {
      const a = this.chain.getAccount(k.address);
      const tx = buildTx(k, a.pendingNonce, { type: 'transfer', to: this.keys[(i + 1) % this.keys.length].address, amount }, this.chain.genesisHash, { keyKnown: a.nonce > 0 });
      const r = this.chain.submitTx(tx);
      assert.ok(r.ok, JSON.stringify(r));
      return tx;
    });
  }
  block(): Block {
    this.t += 10_000;
    return this.chain.produceBlock(this.v, this.t);
  }
  follower(): Chain {
    const c = new Chain(this.genesis);
    for (const b of this.chain.blocks) c.applyBlock(structuredClone(b));
    return c;
  }
  /** The validator signs a changed block, so only the rule under test can stop it. */
  resign(b: Block): Block {
    const header = { height: b.height, prevHash: b.prevHash, timestamp: b.timestamp, proposer: b.proposer, txRoot: computeTxRoot(b.txs, b.height), stateRoot: b.stateRoot };
    const bytes = headerBytes(header);
    return { ...b, ...header, hash: sha3Hex(bytes), signature: sign(this.v.alg, this.v.secretKey, bytes) };
  }
}

/** Blocks 1..n-1 as made, then block n through `change`, applied by a fresh node. */
function applyChanged(net: Net, change: (b: Block) => Block): void {
  const c = new Chain(net.genesis);
  const blocks = net.chain.blocks;
  for (const b of blocks.slice(0, -1)) c.applyBlock(structuredClone(b));
  c.applyBlock(change(structuredClone(blocks[blocks.length - 1])));
}

test('padding: the counts Dovetail proves, the first record repeated', () => {
  assert.equal(paddedCount(1), 256);
  assert.equal(paddedCount(256), 256);
  assert.equal(paddedCount(257), 512);
  assert.equal(paddedCount(10_000), 16_384);
  const p = padded([1, 2, 3]);
  assert.equal(p.length, 256);
  assert.deepEqual(p.slice(0, 4), [1, 2, 3, 1]);
  assert.throws(() => padded([]));
});

test('on the public testnet it starts after block 124,948: below it, blocks stay exactly as before, even with Dovetail installed', () => {
  assert.equal(real.fromHeight, 124_948);
  setAggregator(fakeAggregator());
  const net = new Net(40);
  net.payAll();
  const b = net.block();
  assert.equal(b.sigProof, undefined);
  assert.ok(!b.txs.some(isAggregated));
  assert.equal(b.txRoot, sha3Hex(b.txs.map(txHash).join('')));
  net.follower();
});

test('on: one proof replaces the signatures, hashes stay the same, and another node gets the same state', () => {
  D.fromHeight = 0;
  const log = { proved: [] as number[], verified: [] as number[] };
  setAggregator(fakeAggregator(log));
  const net = new Net(40);
  const sent = net.payAll(); // with their public keys
  const b1 = net.block();
  const sent2 = net.payAll(); // naming keys the chain stored
  const b2 = net.block();
  for (const b of [b1, b2]) {
    assert.equal(b.txs.length, 40);
    assert.ok(b.txs.every(isAggregated), 'every signature folded');
    assert.ok(typeof b.sigProof === 'string');
  }
  assert.deepEqual(log.proved, [256, 256]);
  // A wallet finds its transaction by the hash it computed before sending it.
  for (const tx of sent) assert.equal(net.chain.getTx(txHash(tx))?.height, 1);
  assert.equal(net.chain.mempool.length, 0);
  const f = net.follower();
  assert.equal(f.tipHash, net.chain.tipHash);
  for (const k of net.keys) assert.equal(f.getAccount(k.address).balance, net.chain.getAccount(k.address).balance);
  assert.deepEqual(log.verified, [256, 256]);
  // Block size: one proof in place of 40 signatures.
  const signed = JSON.stringify({ ...b2, sigProof: undefined, txs: b2.txs.map((t, i) => ({ ...t, signature: sent2[i].signature })) }).length;
  assert.ok(JSON.stringify(b2).length < signed / 2);
});

test('too few signatures, or none Dovetail can prove: the block keeps them', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(D.minSignatures - 1);
  net.payAll();
  const small = net.block();
  assert.equal(small.sigProof, undefined);
  assert.ok(!small.txs.some(isAggregated));
  // A prover that fails: the chain does not stop.
  setAggregator({ name: 'broken', prove: () => null, verify: () => false });
  const net2 = new Net(40);
  net2.payAll();
  const b = net2.block();
  assert.equal(b.sigProof, undefined);
  assert.equal(b.txs.length, 40);
  setAggregator(fakeAggregator());
  net2.follower();
});

test('a key that removes itself in a block is checked with the key the chain held right before', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(40);
  net.payAll();
  net.block();
  const [owner] = net.keys;
  const device = generateKeyPair();
  const g = net.chain.genesisHash;
  const nonce = () => net.chain.getAccount(owner.address).pendingNonce;
  assert.ok(net.chain.submitTx(buildTxFor(owner.address, owner, nonce(), { type: 'key_add', role: 'device', alg: device.alg, publicKey: device.publicKey }, g, { keyKnown: true })).ok);
  net.block();
  assert.ok(net.chain.submitTx(buildTxFor(owner.address, device, nonce(), { type: 'transfer', to: net.keys[1].address, amount: 5 }, g, { keyKnown: true })).ok);
  assert.ok(net.chain.submitTx(buildTxFor(owner.address, device, nonce(), { type: 'key_remove', key: device.address }, g, { keyKnown: true })).ok);
  net.payAll();
  const b = net.block();
  assert.ok(b.sigProof && b.txs.filter(isAggregated).length === 42);
  net.follower();
});

test('nothing in a folded block can be changed, and a node without Dovetail refuses it', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(40);
  net.payAll();
  net.block();
  const pay = (t: Tx): Tx => (t.payload.type === 'transfer' ? { ...t, payload: { ...t.payload, amount: t.payload.amount + 1 } } : t);
  assert.throws(() => applyChanged(net, (b) => net.resign({ ...b, txs: [pay(b.txs[0]), ...b.txs.slice(1)] })), /bad signature proof/);
  assert.throws(() => applyChanged(net, (b) => ({ ...b, txs: [pay(b.txs[0]), ...b.txs.slice(1)] })), /bad txRoot/);
  assert.throws(() => applyChanged(net, (b) => ({ ...b, sigProof: '00' + b.sigProof!.slice(2) })), /bad signature proof/);
  assert.throws(() => applyChanged(net, (b) => ({ ...b, sigProof: undefined })), /bad signature proof/);
  // Leaving a transaction out of the proof, with a made-up signature in its place.
  assert.throws(() => applyChanged(net, (b) => net.resign({ ...b, txs: [{ ...b.txs[0], signature: '00'.repeat(4627) }, ...b.txs.slice(1)] })));
  setAggregator(null);
  assert.throws(() => net.follower(), /needs the Dovetail program/);
});

test('before its height a proof is refused', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(40);
  net.payAll();
  net.block();
  D.fromHeight = 5;
  assert.throws(() => net.follower(), /allowed only after block 5/);
});

// The real thing, when the program is built (native/dovetail; see docs/DOVETAIL.md). CI has no Rust, so it skips.
const BIN = defaultDovetailBin();
test('with Dovetail itself: a block of 300 proves, checks, and a changed one fails', { skip: !existsSync(BIN) && 'Dovetail program not built' }, () => {
  D.fromHeight = 0;
  setAggregator(dovetailAggregator(BIN));
  const net = new Net(300);
  net.payAll();
  const b = net.block();
  assert.ok(b.sigProof && b.txs.every(isAggregated));
  assert.ok(b.sigProof.length / 2 < 130_000, `proof of ${b.sigProof.length / 2} bytes`);
  net.follower();
  assert.throws(() => applyChanged(net, (blk) => {
    const t = blk.txs[7];
    const changed = t.payload.type === 'transfer' ? { ...t, payload: { ...t.payload, amount: t.payload.amount + 1 } } : t;
    return net.resign({ ...blk, txs: [...blk.txs.slice(0, 7), changed, ...blk.txs.slice(8)] });
  }), /bad signature proof/);
});

// ---- versions, the way back to plain signatures, and checking history again ----

test('a proof must name the Dovetail version of its height', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(30);
  net.payAll();
  const b = net.block();
  assert.equal(b.sigProofVersion, 1);
  assert.throws(() => applyChanged(net, (blk) => ({ ...blk, sigProofVersion: 2 })), /must use Dovetail version 1/);
  assert.throws(() => applyChanged(net, (blk) => ({ ...blk, sigProofVersion: undefined })), /must use Dovetail version 1/);
});

test('a new version starts at its announced height, and a node keeps the old one for old blocks', () => {
  D.fromHeight = 0;
  D.versions = [{ version: 1, fromHeight: 0, revision: 'a'.repeat(40) }, { version: 2, fromHeight: 2, revision: 'b'.repeat(40) }];
  const v1 = { proved: [] as number[], verified: [] as number[] };
  const v2 = { proved: [] as number[], verified: [] as number[] };
  setAggregator(fakeAggregator(v1), 1);
  setAggregator(fakeAggregator(v2), 2);
  const net = new Net(30);
  for (let i = 0; i < 4; i++) {
    net.payAll();
    net.block();
  }
  assert.deepEqual(net.chain.blocks.map((b) => b.sigProofVersion), [1, 1, 2, 2]);
  net.follower();
  assert.deepEqual([v1.verified.length, v2.verified.length], [2, 2]);
  setAggregator(null, 1);
  assert.throws(() => net.follower(), /needs the Dovetail program for version 1/);
});

test('untilHeight: the validator goes back to plain signatures, and a proof after it is refused', () => {
  D.fromHeight = 0;
  D.untilHeight = 1;
  setAggregator(fakeAggregator());
  const net = new Net(30);
  net.payAll();
  assert.ok(net.block().sigProof);
  net.payAll();
  const plain = net.block();
  assert.equal(plain.sigProof, undefined);
  assert.ok(!plain.txs.some(isAggregated));
  net.follower();
  D.untilHeight = real.untilHeight;
  net.payAll();
  net.block();
  D.untilHeight = 2;
  assert.throws(() => net.follower(), /switched off after block 2/);
});

test('the Dovetail code is pinned to one commit everywhere', () => {
  const rev = real.versions[0].revision;
  assert.match(rev, /^[0-9a-f]{40}$/);
  const root = new URL('..', import.meta.url).pathname;
  assert.ok(readFileSync(join(root, 'native/dovetail/Cargo.toml'), 'utf8').includes(`rev = "${rev}"`), 'Cargo.toml');
  assert.ok(readFileSync(join(root, 'native/dovetail/Cargo.lock'), 'utf8').includes(`git+https://github.com/a16z/dovetail?rev=${rev}#${rev}`), 'Cargo.lock');
  assert.ok(readFileSync(join(root, 'native/dovetail/src/main.rs'), 'utf8').includes(`const DOVETAIL_REVISION: &str = "${rev}";`), 'main.rs');
});

test('with Dovetail itself: the node refuses a program built from other code', { skip: !existsSync(BIN) && 'Dovetail program not built' }, () => {
  assert.equal(programRevision(BIN), real.versions[0].revision);
  assert.match(useDovetail()!, /v1 fe0def4a/);
  D.versions = [{ version: 1, fromHeight: 0, revision: '0'.repeat(40) }];
  assert.throws(() => useDovetail(), /rebuild it/);
});

test('checking history again: a saved chain with proofs checks in full, and a changed one fails at its block', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(30);
  for (let i = 0; i < 3; i++) {
    net.payAll();
    net.block();
  }
  const dir = mkdtempSync(join(tmpdir(), 'cogita-verify-'));
  writeFileSync(join(dir, 'genesis.json'), JSON.stringify(net.genesis));
  writeFileSync(join(dir, 'blocks.jsonl'), net.chain.blocks.map((b) => JSON.stringify(b) + '\n').join(''));
  const r = verifyChain(dir);
  assert.equal(r.height, 3);
  assert.deepEqual([...r.proofs], [[1, 3]]);
  const bad = structuredClone(net.chain.blocks) as Block[];
  bad[1] = { ...bad[1], sigProof: '00' + bad[1].sigProof!.slice(2) };
  writeFileSync(join(dir, 'blocks.jsonl'), bad.map((b) => JSON.stringify(b) + '\n').join(''));
  assert.throws(() => verifyChain(dir), /block 2: bad signature proof/);
});

// ---- the original signatures, kept for about an hour ----

test('the validator keeps each folded signature, and each one checks on its own against its block', () => {
  D.fromHeight = 0;
  setAggregator(fakeAggregator());
  const net = new Net(30);
  const sent = net.payAll();
  const b = net.block();
  const list = net.chain.foldedSignatures(b.height)!;
  assert.equal(list.length, 30);
  assert.deepEqual(new Set(list.map((e) => e.signature)), new Set(sent.map((t) => t.signature)));
  // Another node checks them with the keys it holds, without Dovetail.
  const f = net.follower();
  assert.equal(f.originalSignaturesProblem(b, list), null);
  const swapped = list.map((e, i) => (i === 0 ? { ...e, signature: list[1].signature } : e));
  assert.match(f.originalSignaturesProblem(b, swapped)!, /does not give its hash/);
  assert.match(f.originalSignaturesProblem(b, list.slice(1))!, /29 signatures for 30/);
  assert.equal(net.chain.foldedSignatures(b.height + 1), undefined);
});

test('kept for about an hour, then deleted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-originals-'));
  const store = new OriginalSignatures(dir, 60 * 60_000);
  const now = Date.now();
  store.save(5, now - 2 * 60 * 60_000, [{ hash: 'a'.repeat(64), signature: 'bb' }]);
  store.save(6, now - 10 * 60_000, [{ hash: 'c'.repeat(64), signature: 'dd' }]);
  assert.equal(store.get(5, now), null);
  assert.deepEqual(store.get(6, now), [{ hash: 'c'.repeat(64), signature: 'dd' }]);
  assert.equal(store.prune(now), 1);
  assert.ok(!existsSync(join(dir, '5.json')) && existsSync(join(dir, '6.json')));
  assert.equal(store.get(7, now), null);
});
