// Shared storage as a mining rule (PARAMS.storage.pledge): a pledge of 100 MB to 2 GB, 70% of it kept in verified pieces of
// the history, and a recent storage proof before an account may mine. Cheating: not storing, someone else's pieces, a changed
// piece, a stale proof, a pledge out of range.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { Chain, type Block } from '../src/core/chain.ts';
import { generateKeyPair, randomHex, type KeyPair } from '../src/core/crypto.ts';
import { blockHistoryBytes, buildEpoch, historyBytes, keepsPiece, keptFraction, makeStorageProof, pieceRootsOf, piecesKept, pledgeProblem, totalPieces, type EpochHistory } from '../src/core/history.ts';
import { PARAMS } from '../src/core/params.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { buildTx, makeCommitment, txHash } from '../src/core/tx.ts';
import { DAY, Net } from './helpers.ts';

const S = PARAMS.storage as { fromHeight: number; epochBlocks: number; proofEveryBlocks: number; pledge: { ruleFromHeight: number; proofValidBlocks: number; minBytes: number; maxBytes: number; fillPercent: number } };
const real = { ...S, pledge: { ...S.pledge } };
afterEach(() => Object.assign(S, real, { pledge: { ...real.pledge } }));
const realHold = PARAMS.storage.holdPercent;
afterEach(() => { (PARAMS.storage as { holdPercent: number }).holdPercent = realHold; });

const bytesOf = (blocks: readonly Block[]) => blocks.map((b) => blockHistoryBytes(b, txHash));
const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Math.max(net.t, Date.now()) + DAY); return f; };

function storedNet(ruleAt: number) {
  S.fromHeight = 0;
  S.epochBlocks = 4;
  S.proofEveryBlocks = 2;
  S.pledge.ruleFromHeight = ruleAt;
  S.pledge.proofValidBlocks = 12;
  const net = new Net();
  const keys = Array.from({ length: 3 }, () => generateKeyPair());
  for (const k of keys) net.fund(k.address, 50_000_000);
  for (let h = 0; h < 12; h++) net.block();
  return { net, keys };
}
const store = (chain: Chain) => new Map(chain.epochs.map((h) => [h.epoch, buildEpoch(h.epoch, bytesOf(chain.blocks.slice(h.epoch * S.epochBlocks, (h.epoch + 1) * S.epochBlocks)))]));

/** A storage proof with a pledge, made from what `holder` keeps; `as` signs it (someone else, to try a borrowed store). */
function proof(net: Net, holder: string, as: KeyPair, pledge: number, opts: { tamper?: boolean; keptBy?: string } = {}) {
  const height = net.chain.height;
  const epochs: EpochHistory[] = net.chain.epochs.filter((e) => e.carriedAt <= height);
  const st = store(net.chain);
  const f = pledge ? keptFraction(pledge, epochs) : undefined;
  const owner = opts.keptBy ?? holder;
  const slices = makeStorageProof(net.chain.hashes[height], holder, epochs, (e, p) => (keepsPiece(owner, e, p, f) ? st.get(e)!.pieces[p] : null), (e) => pieceRootsOf(st.get(e)!.levels, st.get(e)!.history.pieceBytes), f);
  if (!slices) return null;
  if (opts.tamper) slices[0] = { ...slices[0], data: 'ee'.repeat(PARAMS.storage.sliceBytes) };
  return buildTx(as, net.chain.getAccount(as.address).pendingNonce, { type: 'storage_proof', height, slices, ...(pledge ? { pledge } : {}) }, net.chain.genesisHash);
}

function commit(net: Net, k: KeyPair) {
  while (net.chain.height % PARAMS.roundBlocks !== 0) net.block();
  const round = Chain.commitRound(net.chain.height + 1);
  const answer = generatePuzzleWithAnswer(net.chain.puzzleSeed(round)!, round).plainAnswer;
  return net.chain.submitTx(buildTx(k, net.chain.getAccount(k.address).pendingNonce, { type: 'commit', round, commitment: makeCommitment(round, answer, k.address, randomHex()) }, net.chain.genesisHash));
}

test('on the public testnet the rule starts after block 200,548 (Jan 10, 12 AM in Dubai): 100 MB to 2 GB, 70% filled, proofs an hour old at most', () => {
  assert.equal(real.pledge.ruleFromHeight, 200_548);
  assert.equal(real.pledge.minBytes, 100_000_000);
  assert.equal(real.pledge.maxBytes, 2_000_000_000);
  assert.equal(real.pledge.fillPercent, 70);
  assert.equal(real.pledge.proofValidBlocks, 450);
  assert.ok(real.fromHeight < real.pledge.ruleFromHeight, 'the store starts before the rule, so there are pieces to keep');
  assert.equal(pledgeProblem(99_999_999) !== null, true);
  assert.equal(pledgeProblem(2_000_000_001) !== null, true);
  assert.equal(pledgeProblem(1.5e8), null);
});

test('70% of the pledge: the whole history while it is small, then a share that shrinks as the history grows, moving nothing else', () => {
  const e = (n: number, pieceBytes: number): EpochHistory => ({ epoch: n, root: '00'.repeat(32), pieceBytes } as EpochHistory);
  const small = [e(0, 1_000_000)]; // 32 MB of pieces
  assert.equal(keptFraction(100_000_000, small), 1, 'a 100 MB pledge keeps all 32 MB: the history is replicated by every miner');
  const big = Array.from({ length: 100 }, (_, i) => e(i, 1_000_000)); // 3.2 GB
  const f = keptFraction(1_000_000_000, big);
  assert.ok(Math.abs(f - 700_000_000 / historyBytes(big)) < 1e-12);
  // Kept bytes land near 70% of the pledge.
  let kept = 0;
  for (const h of big) kept += piecesKept('cog87_miner', h.epoch, f).length * h.pieceBytes;
  assert.ok(Math.abs(kept / 1e9 - 0.7) < 0.08, `${kept / 1e6} MB kept of 1,000 MB`);
  // Growth: the smaller share keeps a subset of what was kept, so pieces are only dropped or added, never swapped.
  const bigger = [...big, ...Array.from({ length: 50 }, (_, i) => e(100 + i, 1_000_000))];
  const g = keptFraction(1_000_000_000, bigger);
  for (const h of big) for (const p of piecesKept('cog87_miner', h.epoch, g)) assert.ok(keepsPiece('cog87_miner', h.epoch, p, f));
  assert.ok(totalPieces() === 32);
});

test('before the rule a miner without storage still mines; after it, only with a pledge and a recent proof', () => {
  const { net, keys } = storedNet(20);
  const [a, b] = keys;
  assert.ok(commit(net, a).ok, 'before the rule');
  const st = net.chain.storageRuleStatus(a.address)!;
  assert.match(st.notice!, /Upgrade to keep mining/);
  while (net.chain.height <= 20) net.block();
  const halted = commit(net, a);
  assert.ok(!halted.ok && /mining needs shared storage/.test(halted.error), JSON.stringify(halted));
  assert.match(net.chain.storageRuleStatus(a.address)!.notice!, /Mining is halted/);
  // b proves 150 MB.
  const tx = proof(net, b.address, b, 150_000_000)!;
  assert.ok(net.chain.submitTx(tx).ok);
  net.block();
  assert.equal(net.chain.storageRuleStatus(b.address)!.ready, true);
  assert.ok(commit(net, b).ok, 'a pledge and a fresh proof');
  // The proof goes stale: mining stops until the helper proves again.
  for (let i = 0; i <= S.pledge.proofValidBlocks; i++) net.block();
  const stale = commit(net, b);
  assert.ok(!stale.ok && /storage proof from the last/.test(stale.error), JSON.stringify(stale));
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});

test('cheating: a pledge out of range, a changed slice, another address\'s proof, and a proof without a pledge do not count', () => {
  const { net, keys } = storedNet(0);
  const [a, b, c] = keys;
  const tooBig = proof(net, a.address, a, 3_000_000_000);
  assert.ok(tooBig && /storage pledge is/.test((net.chain.submitTx(tooBig) as { error: string }).error));
  const changed = proof(net, a.address, a, 150_000_000, { tamper: true })!;
  assert.match((net.chain.submitTx(changed) as { error: string }).error, /slice 1 is not slice/);
  // c sends the slices that b's proof shows: they answer b's challenge, not c's, so they are refused.
  const copied = proof(net, b.address, c, 150_000_000)!;
  assert.ok(!net.chain.submitTx(copied).ok, 'a proof made for another address does not answer this one');
  // A proof with no pledge (the optional form from before the rule) is a valid proof, but not for mining.
  (PARAMS.storage as { holdPercent: number }).holdPercent = 100;
  const noPledge = proof(net, a.address, a, 0)!;
  assert.ok(net.chain.submitTx(noPledge).ok);
  net.block();
  assert.equal(net.chain.storageRuleStatus(a.address)!.ready, false);
  assert.ok(!commit(net, a).ok);
});
