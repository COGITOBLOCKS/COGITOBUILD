// PARAMS.privacy: fixed-amount private pools. Off until its height. The rules are tested with a stand-in proof system; the
// last tests use the real private-pool program (native/private), when it is built.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { afterEach } from 'node:test';
import { Chain } from '../src/core/chain.ts';
import { bytesToHex, generateKeyPair, sha3Hex } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { getPrivacyBackend, newNote, newViewingKey, openAsViewer, sealForViewer, setPrivacyBackend, withdrawalBinding, type PrivacyBackend } from '../src/core/private.ts';
import { buildTx, txFeeUnits, type Tx } from '../src/core/tx.ts';
import { defaultPrivateBin, noteCommitment, privateBackend, proveWithdrawal, usePrivatePools } from '../src/node/private.ts';
import { DAY, Net } from './helpers.ts';

const P = PARAMS.privacy as { fromHeight: number; minDelayBlocks: number; poolUnits: number[]; rootsKept: number; revision: string };
const F = PARAMS.fees as { fromHeight: number };
const real = { p: { ...P, poolUnits: [...P.poolUnits] }, f: { ...F } };
afterEach(() => {
  Object.assign(P, real.p);
  Object.assign(F, real.f);
  setPrivacyBackend(null);
});

/** A digest made of 8 field elements below the KoalaBear prime. */
const digest = (label: string) => {
  const h = sha3Hex(label);
  return Array.from({ length: 8 }, (_, i) => (parseInt(h.slice(8 * i, 8 * i + 8), 16) % 2_000_000_000).toString(16).padStart(8, '0').match(/../g)!.reverse().join('')).join('');
};

/** A stand-in proof system: the proof is a hash of the public values, and the tree root a hash of the leaves. */
const fake: PrivacyBackend = {
  name: 'stand-in',
  root: (leaves) => digest(`root|${leaves.join(',')}`),
  verify: (root, nullifier, bind, proof) => bytesToHex(proof) === sha3Hex(`${root}|${nullifier}|${bind}`),
};
const fakeProof = (root: string, nullifier: string, bind: string) => sha3Hex(`${root}|${nullifier}|${bind}`);

const replay = (net: Net) => {
  const f = new Chain(net.genesis);
  for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Math.max(net.t, Date.now()) + DAY);
  return f;
};

function setup(delay = 2) {
  P.fromHeight = 0;
  P.minDelayBlocks = delay;
  P.poolUnits = [1_000, 10_000];
  setPrivacyBackend(fake);
  const net = new Net();
  const alice = generateKeyPair();
  net.fund(alice.address, 100_000);
  net.block();
  return { net, alice };
}

const withdrawTx = (net: Net, pool: number, root: string, nullifier: string, to: string, from = generateKeyPair(), proof?: string) => {
  const bind = withdrawalBinding(PARAMS.chainId, pool, to, from.address);
  return buildTx(from, net.chain.getAccount(from.address).pendingNonce, { type: 'private_withdraw', pool, root, nullifier, to, proof: proof ?? fakeProof(root, nullifier, bind) }, net.chain.genesisHash);
};

test('on the public testnet it starts after block 168,148: before that, deposits are refused', () => {
  assert.equal(real.p.fromHeight, 168_148);
  const net = new Net();
  const a = generateKeyPair();
  net.fund(a.address, 1_000_000_000);
  net.block();
  const r = net.chain.submitTx(buildTx(a, 0, { type: 'private_deposit', pool: 0, commitment: digest('c') }, net.chain.genesisHash));
  assert.ok(!r.ok && /not switched on/.test(r.error), JSON.stringify(r));
});

test('a deposit locks the pool amount; a withdrawal from a new account pays it out to anyone after the delay, once', () => {
  const { net, alice } = setup(2);
  const supply = net.chain.supplyUnits();
  assert.ok(net.chain.submitTx(buildTx(alice, 0, { type: 'private_deposit', pool: 1, commitment: digest('note1') }, net.chain.genesisHash)).ok);
  net.block();
  assert.equal(net.chain.getAccount(alice.address).balance, 90_000);
  assert.equal(net.chain.supplyUnits(), supply);
  const pool = net.chain.privatePool(1)!;
  assert.equal(pool.deposits, 1);
  const root = pool.roots.at(-1)!.root;
  const bob = generateKeyPair();
  const nullifier = digest('null1');
  // Too soon: the root must be minDelayBlocks old.
  const early = net.chain.submitTx(withdrawTx(net, 1, root, nullifier, bob.address));
  assert.ok(!early.ok && /too new/.test(early.error), JSON.stringify(early));
  net.block();
  net.block();
  const w = withdrawTx(net, 1, root, nullifier, bob.address);
  assert.ok(net.chain.submitTx(w).ok);
  net.block();
  assert.equal(net.chain.getAccount(bob.address).balance, 10_000);
  assert.equal(net.chain.nullifierSpent(nullifier), net.chain.height);
  assert.equal(net.chain.supplyUnits(), supply);
  // The same deposit cannot be taken twice, from any account.
  const again = net.chain.submitTx(withdrawTx(net, 1, root, nullifier, bob.address));
  assert.ok(!again.ok && /already withdrawn/.test(again.error), JSON.stringify(again));
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('the proof is bound to who gets the coins and who sends it: changing either is refused', () => {
  const { net, alice } = setup(0);
  assert.ok(net.chain.submitTx(buildTx(alice, 0, { type: 'private_deposit', pool: 0, commitment: digest('n') }, net.chain.genesisHash)).ok);
  net.block();
  const root = net.chain.privatePool(0)!.roots.at(-1)!.root;
  const bob = generateKeyPair();
  const mallory = generateKeyPair();
  const w = withdrawTx(net, 0, root, digest('x'), bob.address);
  const stolen = structuredClone(w) as Tx;
  (stolen.payload as { to: string }).to = mallory.address;
  const resigned = buildTx(mallory, 0, stolen.payload, net.chain.genesisHash);
  const r = net.chain.submitTx(resigned);
  assert.ok(!r.ok && /bad withdrawal proof/.test(r.error), JSON.stringify(r));
  // Another sender, with the right recipient, is refused too.
  const r2 = net.chain.submitTx(buildTx(mallory, 0, w.payload, net.chain.genesisHash));
  assert.ok(!r2.ok && /bad withdrawal proof/.test(r2.error), JSON.stringify(r2));
  assert.ok(net.chain.submitTx(w).ok);
});

test('unknown roots, empty pools and duplicate commitments are refused; without the program a node says so', () => {
  const { net, alice } = setup(0);
  const bob = generateKeyPair();
  const r0 = net.chain.submitTx(withdrawTx(net, 0, digest('r'), digest('n'), bob.address));
  assert.ok(!r0.ok && /nothing to withdraw/.test(r0.error));
  assert.ok(net.chain.submitTx(buildTx(alice, 0, { type: 'private_deposit', pool: 0, commitment: digest('c') }, net.chain.genesisHash)).ok);
  net.block();
  const dup = net.chain.submitTx(buildTx(alice, 1, { type: 'private_deposit', pool: 0, commitment: digest('c') }, net.chain.genesisHash, { keyKnown: true }));
  assert.ok(!dup.ok && /already in the pool/.test(dup.error));
  const r1 = net.chain.submitTx(withdrawTx(net, 0, digest('other root'), digest('n'), bob.address));
  assert.ok(!r1.ok && /recent roots/.test(r1.error));
  const bad = net.chain.submitTx(buildTx(alice, 1, { type: 'private_deposit', pool: 7, commitment: digest('d') }, net.chain.genesisHash, { keyKnown: true }));
  assert.ok(!bad.ok && /no such pool/.test(bad.error));
  setPrivacyBackend(null);
  const root = net.chain.privatePool(0)!.roots.at(-1)!.root;
  const r2 = net.chain.submitTx(withdrawTx(net, 0, root, digest('n'), bob.address));
  assert.ok(!r2.ok && /private-pool program/.test(r2.error), JSON.stringify(r2));
});

test('with fees on, a withdrawal pays its fee out of the pool amount, so the sending account needs nothing', () => {
  F.fromHeight = 0;
  const { net, alice } = setup(0);
  P.poolUnits = [1_000, 100_000_000];
  net.fund(alice.address, 200_000_000);
  net.block();
  assert.ok(net.chain.submitTx(buildTx(alice, 0, { type: 'private_deposit', pool: 1, commitment: digest('f') }, net.chain.genesisHash)).ok);
  net.block();
  const root = net.chain.privatePool(1)!.roots.at(-1)!.root;
  const bob = generateKeyPair();
  const w = withdrawTx(net, 1, root, digest('fn'), bob.address);
  assert.ok(net.chain.submitTx(w).ok);
  const burned = net.chain.burnedUnits;
  net.block();
  assert.equal(net.chain.getAccount(bob.address).balance, 100_000_000 - txFeeUnits(w));
  assert.equal(net.chain.burnedUnits - burned, txFeeUnits(w));
  // A pool amount below the fee cannot be withdrawn this way.
  assert.ok(net.chain.submitTx(buildTx(alice, 1, { type: 'private_deposit', pool: 0, commitment: digest('g') }, net.chain.genesisHash, { keyKnown: true })).ok);
  net.block();
  const small = net.chain.submitTx(withdrawTx(net, 0, net.chain.privatePool(0)!.roots.at(-1)!.root, digest('gn'), bob.address));
  assert.ok(!small.ok && /more than the pool pays/.test(small.error), JSON.stringify(small));
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('a viewing key opens the notes sealed for it, and no other', () => {
  const view = newViewingKey();
  const other = newViewingKey();
  const note = newNote();
  const sealed = sealForViewer(view.publicKey, new TextEncoder().encode(JSON.stringify(note)));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(openAsViewer(view.secretKey, sealed)!)), note);
  assert.equal(openAsViewer(other.secretKey, sealed), null);
  const changed = sealed.slice(0, -1) + (sealed.endsWith('0') ? '1' : '0');
  assert.equal(openAsViewer(view.secretKey, changed), null);
  assert.ok(sealed.length / 2 <= PARAMS.privacy.maxNoteBytes, `${sealed.length / 2} bytes`);
});

const built = existsSync(defaultPrivateBin());

test('the real program: a deposit, a Plonky3 proof, a withdrawal to a new account, checked again by a follower', { skip: !built && 'native/private is not built' }, () => {
  P.fromHeight = 0;
  P.minDelayBlocks = 1;
  P.poolUnits = [1_000, 10_000];
  assert.equal(usePrivatePools(), defaultPrivateBin());
  const net = new Net();
  const alice = generateKeyPair();
  net.fund(alice.address, 100_000);
  net.block();
  const view = newViewingKey();
  const note = newNote();
  const { commitment, nullifier } = noteCommitment(note);
  const sealed = sealForViewer(view.publicKey, new TextEncoder().encode(JSON.stringify(note)));
  assert.ok(net.chain.submitTx(buildTx(alice, 0, { type: 'private_deposit', pool: 0, commitment, note: sealed }, net.chain.genesisHash)).ok);
  // Someone else's deposit in the same pool, so the tree has more than one leaf.
  const carol = generateKeyPair();
  net.fund(carol.address, 10_000);
  net.block();
  assert.ok(net.chain.submitTx(buildTx(carol, 0, { type: 'private_deposit', pool: 0, commitment: noteCommitment(newNote()).commitment }, net.chain.genesisHash)).ok);
  net.block();
  net.block();
  const leaves = net.chain.privateLeaves(0);
  assert.equal(leaves.length, 2);
  // The viewing key's holder reads the note back from the deposit.
  assert.deepEqual(JSON.parse(new TextDecoder().decode(openAsViewer(view.secretKey, sealed)!)), note);
  const sender = generateKeyPair();
  const bob = generateKeyPair();
  const t0 = performance.now();
  const w = proveWithdrawal(note, leaves.indexOf(commitment), leaves, withdrawalBinding(PARAMS.chainId, 0, bob.address, sender.address));
  const proveMs = performance.now() - t0;
  assert.equal(w.nullifier, nullifier);
  assert.equal(w.root, net.chain.privatePool(0)!.roots.at(-1)!.root);
  // Sent to someone else, the proof is refused.
  const mallory = generateKeyPair();
  const stolen = net.chain.submitTx(buildTx(sender, 0, { type: 'private_withdraw', pool: 0, root: w.root, nullifier: w.nullifier, to: mallory.address, proof: w.proof }, net.chain.genesisHash));
  assert.ok(!stolen.ok && /bad withdrawal proof/.test(stolen.error));
  const tx = buildTx(sender, 0, { type: 'private_withdraw', pool: 0, root: w.root, nullifier: w.nullifier, to: bob.address, proof: w.proof }, net.chain.genesisHash);
  const t1 = performance.now();
  assert.ok(net.chain.submitTx(tx).ok);
  const checkMs = performance.now() - t1;
  net.block();
  assert.equal(net.chain.getAccount(bob.address).balance, 1_000);
  console.log(`# withdrawal: proof ${w.proof.length / 2} bytes, made in ${proveMs.toFixed(0)} ms, checked in ${checkMs.toFixed(0)} ms`);
  // A follower computes the same roots and checks the proof itself.
  const follower = new Chain(net.genesis);
  for (const b of net.chain.blocks) follower.applyBlock(structuredClone(b), net.t + DAY);
  assert.equal(follower.stateRoot(), net.chain.stateRoot());
  // A changed proof is refused.
  assert.ok(getPrivacyBackend());
  const flipped = w.proof.slice(0, 2000) + (w.proof[2000] === '0' ? '1' : '0') + w.proof.slice(2001);
  assert.equal(privateBackend().verify(w.root, w.nullifier, withdrawalBinding(PARAMS.chainId, 0, bob.address, sender.address), Buffer.from(flipped, 'hex')), false);
});
