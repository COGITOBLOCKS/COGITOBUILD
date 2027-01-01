// Every switch of the January 2027 upgrade on at once, crossing both heights on one chain, with the real Dovetail and
// private-pool programs when they are built: what each stakeholder relies on, and the attacks against it.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { afterEach } from 'node:test';
import { setAggregator } from '../src/core/aggregate.ts';
import { Chain, computeTxRoot, headerBytes, isAggregated, type Block, type Genesis } from '../src/core/chain.ts';
import { generateKeyPair, sha3Hex, sign, type KeyPair } from '../src/core/crypto.ts';
import { NOT_SCHEDULED, PARAMS } from '../src/core/params.ts';
import { newNote, setPrivacyBackend, withdrawalBinding } from '../src/core/private.ts';
import { buildTx, checkTxStateless, txFeeUnits, txHash, type Tx } from '../src/core/tx.ts';
import { defaultDovetailBin, dovetailAggregator } from '../src/node/dovetail.ts';

const errOf = (r: { ok: boolean; error?: string }) => r.error ?? '';
import { defaultPrivateBin, noteCommitment, proveWithdrawal, usePrivatePools } from '../src/node/private.ts';

type Sw = { fromHeight: number };
const U = PARAMS.upgrade as Sw;
const B = PARAMS.batching as Sw;
const F = PARAMS.fees as Sw;
const D = PARAMS.dovetail as Sw & { untilHeight: number };
const P = PARAMS.privacy as Sw & { minDelayBlocks: number; poolUnits: number[] };
const real = { u: { ...U }, b: { ...B }, f: { ...F }, d: { ...D }, p: { ...P, poolUnits: [...P.poolUnits] } };
afterEach(() => {
  Object.assign(U, real.u); Object.assign(B, real.b); Object.assign(F, real.f); Object.assign(D, real.d);
  Object.assign(P, real.p, { poolUnits: [...real.p.poolUnits] });
  setAggregator(null);
  setPrivacyBackend(null);
});

const DOVETAIL = existsSync(defaultDovetailBin());
const PRIVATE = existsSync(defaultPrivateBin());
const H1 = 10; // Dovetail, batching and fees start after this block
const H2 = 14; // private transfers start after this block

function allOn() {
  U.fromHeight = 0;
  B.fromHeight = F.fromHeight = D.fromHeight = H1;
  P.fromHeight = H2;
  P.minDelayBlocks = 1;
  P.poolUnits = [10_000_000, 100_000_000];
  if (DOVETAIL) setAggregator(dovetailAggregator());
  if (PRIVATE) usePrivatePools();
}

class Net {
  t = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  v = generateKeyPair();
  keys: KeyPair[];
  genesis: Genesis;
  chain: Chain;
  total: number;
  constructor(accounts: number) {
    this.keys = Array.from({ length: accounts }, () => generateKeyPair());
    this.genesis = {
      chainId: PARAMS.chainId, timestamp: this.t, message: 'stakeholders', validators: [{ address: this.v.address, alg: this.v.alg, publicKey: this.v.publicKey }],
      allocations: this.keys.map((k) => ({ address: k.address, units: 10 ** 9 })),
    };
    this.chain = new Chain(this.genesis);
    this.total = accounts * 10 ** 9;
  }
  payAll(): Tx[] {
    return this.keys.map((k, i) => {
      const a = this.chain.getAccount(k.address);
      const tx = buildTx(k, a.pendingNonce, { type: 'transfer', to: this.keys[(i + 1) % this.keys.length].address, amount: 1_000 }, this.chain.genesisHash, { keyKnown: a.nonce > 0 });
      const r = this.chain.submitTx(tx);
      assert.ok(r.ok, JSON.stringify(r));
      return tx;
    });
  }
  block(): Block {
    this.t += 8_000;
    return this.chain.produceBlock(this.v, this.t);
  }
  to(height: number) {
    while (this.chain.height < height) this.block();
  }
  replay(): Chain {
    const c = new Chain(this.genesis);
    for (const b of this.chain.blocks) c.applyBlock(structuredClone(b), this.t + 60_000);
    return c;
  }
  resign(b: Block): Block {
    const header = { height: b.height, prevHash: b.prevHash, timestamp: b.timestamp, proposer: b.proposer, txRoot: computeTxRoot(b.txs, b.height), stateRoot: b.stateRoot };
    const bytes = headerBytes(header);
    return { ...b, ...header, hash: sha3Hex(bytes), signature: sign(this.v.alg, this.v.secretKey, bytes) };
  }
  /** Nothing is made or lost: balances, stakes and pools plus everything burned equal the genesis total. */
  conserved() {
    assert.equal(this.chain.supplyUnits() + this.chain.burnedUnits, this.total);
  }
}

test('every switch on across both heights: blocks fold, fees burn, a private transfer works, nothing is made or lost, and another node agrees', { timeout: 300_000 }, () => {
  allOn();
  const net = new Net(40);
  net.payAll();
  const before = net.block();
  assert.equal(before.sigProof, undefined, 'no proof below the height');
  assert.equal(net.chain.burnedUnits, 0, 'no fee below the height');
  net.to(H1);
  const sent = net.payAll();
  const burned = net.chain.burnedUnits;
  const folded = net.block();
  assert.equal(folded.height, H1 + 1);
  if (DOVETAIL) assert.ok(folded.sigProof && folded.txs.every(isAggregated), 'the first block after the height carries one proof');
  assert.equal(net.chain.burnedUnits - burned, sent.reduce((n, t) => n + txFeeUnits(t), 0), 'each sender burned exactly its fee');
  net.conserved();

  if (PRIVATE) {
    net.to(H2);
    const [alice, carol] = net.keys;
    const note = newNote();
    const { commitment } = noteCommitment(note);
    const dep = buildTx(alice, net.chain.getAccount(alice.address).pendingNonce, { type: 'private_deposit', pool: 0, commitment }, net.chain.genesisHash, { keyKnown: true });
    assert.ok(net.chain.submitTx(dep).ok);
    assert.ok(net.chain.submitTx(buildTx(carol, net.chain.getAccount(carol.address).pendingNonce, { type: 'private_deposit', pool: 0, commitment: noteCommitment(newNote()).commitment }, net.chain.genesisHash, { keyKnown: true })).ok);
    net.block(); net.block(); net.block();
    const leaves = net.chain.privateLeaves(0);
    const sender = generateKeyPair();
    const bob = generateKeyPair();
    const w = proveWithdrawal(note, leaves.indexOf(commitment), leaves, withdrawalBinding(PARAMS.chainId, 0, bob.address, sender.address));
    const wtx = buildTx(sender, 0, { type: 'private_withdraw', pool: 0, root: w.root, nullifier: w.nullifier, to: bob.address, proof: w.proof }, net.chain.genesisHash);
    // Forged: random bytes of the same length, and a proof with one byte changed.
    const junk = buildTx(generateKeyPair(), 0, { type: 'private_withdraw', pool: 0, root: w.root, nullifier: w.nullifier, to: bob.address, proof: sha3Hex('x').repeat(w.proof.length / 64 + 1).slice(0, w.proof.length) }, net.chain.genesisHash);
    assert.match(errOf(net.chain.submitTx(junk)), /bad withdrawal proof/);
    const flipped = w.proof.slice(0, 2000) + (w.proof[2000] === '0' ? '1' : '0') + w.proof.slice(2001);
    const changed = buildTx(sender, 0, { type: 'private_withdraw', pool: 0, root: w.root, nullifier: w.nullifier, to: bob.address, proof: flipped }, net.chain.genesisHash);
    assert.match(errOf(net.chain.submitTx(changed)), /bad withdrawal proof/);
    // Too big for any block: refused before it is checked.
    assert.match(checkTxStateless({ ...wtx, payload: { ...wtx.payload, proof: 'ab'.repeat(PARAMS.privacy.maxProofBytes + 1) } } as Tx, { verifySignature: false }) ?? '', /bad proof/);
    assert.ok(net.chain.submitTx(wtx).ok);
    net.block();
    const fee = txFeeUnits(wtx);
    assert.ok(fee > 0, 'the withdrawal paid a fee for its bytes');
    assert.equal(net.chain.getAccount(bob.address).balance, P.poolUnits[0] - fee, 'bob got the pool amount less the fee');
    // The same note a second time, to someone else, from someone else: spent.
    const again = proveWithdrawal(note, leaves.indexOf(commitment), leaves, withdrawalBinding(PARAMS.chainId, 0, carol.address, carol.address));
    const r = net.chain.submitTx(buildTx(carol, net.chain.getAccount(carol.address).pendingNonce, { type: 'private_withdraw', pool: 0, root: again.root, nullifier: again.nullifier, to: carol.address, proof: again.proof }, net.chain.genesisHash, { keyKnown: true }));
    assert.match(errOf(r), /already withdrawn/);
    net.conserved();
  }
  const other = net.replay();
  assert.equal(other.stateRoot(), net.chain.stateRoot(), 'a follower replaying every block agrees');
  assert.equal(other.burnedUnits, net.chain.burnedUnits);
});

test('a node still on the old rules stops at the first new block: no silent fork', { timeout: 120_000 }, () => {
  allOn();
  const net = new Net(30);
  net.to(H1);
  net.payAll();
  net.block();
  // The same blocks, read by a node whose switches have no start height.
  const blocks = net.chain.blocks.map((b) => structuredClone(b));
  Object.assign(F, { fromHeight: NOT_SCHEDULED }); Object.assign(D, { fromHeight: NOT_SCHEDULED }); Object.assign(B, { fromHeight: NOT_SCHEDULED });
  const old = new Chain(net.genesis);
  for (const b of blocks.slice(0, -1)) old.applyBlock(b, net.t + 60_000);
  assert.throws(() => old.applyBlock(blocks[blocks.length - 1], net.t + 60_000));
  assert.equal(old.height, H1, 'it stays on the last block both rule sets share');
});

test('a signature swapped for "@" and a hash outside a proof is refused, in the waiting pool and in a block', () => {
  allOn();
  const net = new Net(3);
  net.to(H1);
  const [a, b] = net.keys;
  const tx = buildTx(a, 0, { type: 'transfer', to: b.address, amount: 5 }, net.chain.genesisHash);
  const smuggled = { ...tx, signature: '@' + txHash(tx) };
  assert.ok(!net.chain.submitTx(smuggled).ok);
  // A validator that puts it in a block without a proof: every node refuses the block.
  assert.ok(net.chain.submitTx(tx).ok);
  net.block();
  const last = structuredClone(net.chain.blocks.at(-1)!);
  const c = new Chain(net.genesis);
  for (const blk of net.chain.blocks.slice(0, -1)) c.applyBlock(structuredClone(blk), net.t + 60_000);
  const forged = net.resign({ ...last, txs: last.txs.map((t) => (t.payload.type === 'transfer' ? { ...t, signature: '@' + txHash(t) } : t)) });
  assert.throws(() => c.applyBlock(forged, net.t + 60_000));
});

test('across the height: an included transaction cannot be replayed, and hiding bytes in the signature fails its check', () => {
  allOn();
  const net = new Net(3);
  const [a, b] = net.keys;
  const tx = buildTx(a, 0, { type: 'transfer', to: b.address, amount: 5 }, net.chain.genesisHash);
  assert.ok(net.chain.submitTx(tx).ok);
  net.block();
  net.to(H1 + 1);
  assert.ok(!net.chain.submitTx(tx).ok, 'same transaction after the height');
  // The fee counts every byte but the signature: a longer "signature" carrying data is not a valid signature.
  const padded = buildTx(a, 1, { type: 'transfer', to: b.address, amount: 5 }, net.chain.genesisHash, { keyKnown: true });
  assert.ok(!net.chain.submitTx({ ...padded, signature: padded.signature + 'ab'.repeat(50_000) }).ok);
  // A memo over 64 bytes is refused once fees are on.
  const memo = buildTx(a, 1, { type: 'transfer', to: b.address, amount: 5, memo: 'é'.repeat(40) }, net.chain.genesisHash, { keyKnown: true });
  assert.match(errOf(net.chain.submitTx(memo)), /memo longer than 64 bytes/);
});

test('with Dovetail itself: a proof moved from another block is refused', { skip: !DOVETAIL && 'Dovetail program not built', timeout: 300_000 }, () => {
  allOn();
  const net = new Net(30);
  net.to(H1);
  net.payAll();
  const first = net.block();
  net.payAll();
  net.block();
  assert.ok(first.sigProof);
  const c = new Chain(net.genesis);
  for (const blk of net.chain.blocks.slice(0, -1)) c.applyBlock(structuredClone(blk), net.t + 60_000);
  const last = structuredClone(net.chain.blocks.at(-1)!);
  assert.throws(() => c.applyBlock(net.resign({ ...last, sigProof: first.sigProof }), net.t + 60_000), /bad signature proof/);
  assert.throws(() => c.applyBlock(net.resign({ ...last, sigProof: last.sigProof!.slice(0, 1000) }), net.t + 60_000));
  c.applyBlock(structuredClone(net.chain.blocks.at(-1)!), net.t + 60_000);
});
