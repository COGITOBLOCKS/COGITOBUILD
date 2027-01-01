// The miner history store (PARAMS.storage): epoch roots in headers, pieces kept by address, proofs on random slices.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { Chain, headerBytes, type Block } from '../src/core/chain.ts';
import { canonicalJson, generateKeyPair, sha3Hex, sign, utf8ToBytes, type KeyPair } from '../src/core/crypto.ts';
import { blockHistoryBytes, buildEpoch, keepsPiece, makeStorageProof, pieceRoot, pieceRootsOf, rebuildEpoch, rootFromPieceRoots, totalPieces, type EpochHistory } from '../src/core/history.ts';
import { bytesToHex } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { buildTx, txHash } from '../src/core/tx.ts';
import { DAY, Net } from './helpers.ts';

const S = PARAMS.storage as { fromHeight: number; epochBlocks: number; holdPercent: number; proofEveryBlocks: number; challengeMaxAgeBlocks: number; rewardUnits: number; rewardFromHeight: number };
const real = { ...S };
afterEach(() => Object.assign(S, real));

const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Math.max(net.t, Date.now()) + DAY); return f; };
const bytesOf = (blocks: readonly Block[]) => blocks.map((b) => blockHistoryBytes(b, txHash));

/** A chain with the store on from genesis, epochs of 4 blocks, and some payments in it. */
function storedNet(blocks = 12) {
  S.fromHeight = 0;
  S.epochBlocks = 4;
  const net = new Net();
  const keys = Array.from({ length: 3 }, () => generateKeyPair());
  for (let h = 0; h < blocks; h++) {
    if (h < 3) net.fund(keys[h].address, 50_000_000);
    net.block();
  }
  return { net, keys };
}

/** What a miner keeps: every epoch's pieces, rebuilt here from the blocks. */
function minerStore(chain: Chain) {
  const blocks = chain.blocks;
  const epochs = new Map<number, ReturnType<typeof buildEpoch>>();
  for (const h of chain.epochs) epochs.set(h.epoch, buildEpoch(h.epoch, bytesOf(blocks.slice(h.epoch * S.epochBlocks, (h.epoch + 1) * S.epochBlocks))));
  return epochs;
}

test('on the public testnet it starts after block 168,148: below it, no history in any header, and headers hash as before', () => {
  assert.equal(real.fromHeight, 168_148);
  const net = new Net();
  const b = net.block();
  assert.equal(b.history, undefined);
  const { height, prevHash, timestamp, proposer, txRoot, stateRoot } = b;
  assert.deepEqual(headerBytes(b), utf8ToBytes(`COGITO_BLOCK_V1|${canonicalJson({ height, prevHash, timestamp, proposer, txRoot, stateRoot })}`));
});

test('the block after each epoch carries its root; another node works it out and agrees', () => {
  const { net } = storedNet(12);
  const carriers = net.chain.blocks.filter((b) => b.history).map((b) => [b.height, b.history!.epoch]);
  assert.deepEqual(carriers, [[5, 0], [9, 1]]);
  assert.equal(net.chain.epochs.length, 2);
  assert.equal(replay(net).tipHash, net.chain.tipHash);
});

test('a wrong, missing or extra root is refused', () => {
  const { net } = storedNet(6);
  // The validator signs the changed block, so only the rule under test can stop it.
  const resign = (b: Block): Block => {
    const bytes = headerBytes(b);
    return { ...b, hash: sha3Hex(bytes), signature: sign(net.v.alg, net.v.secretKey, bytes) };
  };
  const apply = (height: number, change: (b: Block) => Block) => {
    const f = new Chain(net.genesis);
    for (const b of net.chain.blocks.slice(0, height - 1)) f.applyBlock(structuredClone(b));
    f.applyBlock(resign(change(structuredClone(net.chain.blocks[height - 1]))));
  };
  assert.throws(() => apply(5, (b) => ({ ...b, history: { ...b.history!, root: '00'.repeat(32) } })), /wrong history root for epoch 0/);
  assert.throws(() => apply(5, (b) => ({ ...b, history: undefined })), /must carry the history root of epoch 0/);
  assert.throws(() => apply(4, (b) => ({ ...b, history: net.chain.blocks[4].history })), /must not carry a history root/);
});

test('any half of an epoch\'s pieces rebuilds its blocks', () => {
  const { net } = storedNet(6);
  const blocks = bytesOf(net.chain.blocks.slice(0, 4));
  const { history, pieces } = buildEpoch(0, blocks);
  assert.equal(history.root, net.chain.epochs[0].root);
  assert.equal(pieces.length, totalPieces());
  const half = pieces.map((p, i) => (i % 2 ? p : undefined)); // every other piece
  assert.deepEqual(rebuildEpoch(half, history), blocks);
  const parityOnly = pieces.map((p, i) => (i >= pieces.length / 2 ? p : undefined));
  assert.deepEqual(rebuildEpoch(parityOnly, history), blocks);
});

test('a miner with one piece and the pieces\' roots checks it against the header', () => {
  const { net } = storedNet(6);
  const { history, pieces, levels } = buildEpoch(0, bytesOf(net.chain.blocks.slice(0, 4)));
  const roots = pieceRootsOf(levels, history.pieceBytes);
  assert.equal(roots.length, totalPieces());
  assert.equal(bytesToHex(rootFromPieceRoots(roots)), net.chain.epochs[0].root);
  for (const [i, p] of pieces.entries()) assert.deepEqual(pieceRoot(p), roots[i]);
});

test('an address keeps about 1% of the pieces', () => {
  let kept = 0;
  const n = 200_000;
  for (let i = 0; i < n; i++) if (keepsPiece(`addr${i % 500}`, Math.floor(i / 500), i % 32)) kept++;
  assert.ok(Math.abs(kept / n - 0.01) < 0.002, `${((100 * kept) / n).toFixed(2)}%`);
});

/** A storage proof from `key`'s kept pieces, for the challenge of the newest block. */
function proofTx(net: Net, key: KeyPair, store: Map<number, ReturnType<typeof buildEpoch>>, tamper = false) {
  const height = net.chain.height;
  const epochs: EpochHistory[] = net.chain.epochs.filter((e) => e.carriedAt <= height);
  const rootsOf = (e: number) => pieceRootsOf(store.get(e)!.levels, store.get(e)!.history.pieceBytes);
  const slices = makeStorageProof(net.chain.hashes[height], key.address, epochs, (e, p) => (keepsPiece(key.address, e, p) ? store.get(e)!.pieces[p] : null), rootsOf);
  assert.ok(slices, 'the miner keeps pieces it can be asked for');
  if (tamper) slices![1] = { ...slices![1], data: 'ff'.repeat(PARAMS.storage.sliceBytes) };
  return buildTx(key, net.chain.getAccount(key.address).pendingNonce, { type: 'storage_proof', height, slices: slices! }, net.chain.genesisHash);
}

test('a miner proves it keeps its pieces; a wrong slice, a second proof too soon and an old challenge are refused', () => {
  const { net, keys } = storedNet(12);
  S.holdPercent = 50; // a short test chain has few pieces: keep half, so every key has some
  const key = keys[0];
  const store = minerStore(net.chain);
  const bad = net.chain.submitTx(proofTx(net, key, store, true));
  assert.ok(!bad.ok && /slice 2 is not slice/.test(bad.error), JSON.stringify(bad));
  assert.ok(net.chain.submitTx(proofTx(net, key, store)).ok);
  const before = net.chain.getAccount(key.address).balance;
  const b = net.block();
  assert.ok(b.txs.some((t) => t.payload.type === 'storage_proof'));
  // The trial weeks: counted, not paid.
  assert.equal(net.chain.getAccount(key.address).balance, before);
  const now = minerStore(net.chain); // block 13 carried one more epoch
  const soon = net.chain.submitTx(proofTx(net, key, now));
  assert.ok(!soon.ok && /one storage proof every/.test(soon.error));
  // An old challenge.
  const old = proofTx(net, keys[1], now);
  for (let i = 0; i <= S.challengeMaxAgeBlocks; i++) net.block();
  const late = net.chain.submitTx(old);
  assert.ok(!late.ok && /one of the last/.test(late.error), JSON.stringify(late));
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('after the trial weeks a proof is paid', () => {
  const { net, keys } = storedNet(12);
  S.holdPercent = 50;
  S.rewardFromHeight = 0;
  const store = minerStore(net.chain);
  const before = net.chain.getAccount(keys[2].address).balance;
  assert.ok(net.chain.submitTx(proofTx(net, keys[2], store)).ok);
  net.block();
  assert.equal(net.chain.getAccount(keys[2].address).balance, before + S.rewardUnits);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('before the store is on, a storage proof is refused', () => {
  const net = new Net();
  const k = generateKeyPair();
  net.fund(k.address);
  net.block();
  const r = net.chain.submitTx(buildTx(k, 0, { type: 'storage_proof', height: 1, slices: Array.from({ length: PARAMS.storage.slicesPerProof }, () => ({ data: '00'.repeat(PARAMS.storage.sliceBytes), path: [] })) }, net.chain.genesisHash));
  assert.ok(!r.ok && /not switched on/.test(r.error), JSON.stringify(r));
});
