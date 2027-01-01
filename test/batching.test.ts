// Batched mining answers: their own places in a block, and signatures that may be deleted after a week.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { afterEach } from 'node:test';
import { Chain, computeTxRoot, headerBytes, type Block } from '../src/core/chain.ts';
import { generateKeyPair, randomHex, sha3Hex, sign, type KeyPair } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { answerId, isAnswer, makeCommitment, txHash } from '../src/core/tx.ts';
import { convertChain } from '../src/node/compact.ts';
import { openBlockFile } from '../src/node/open-chain.ts';
import { SlimBlockFile } from '../src/node/slim-file.ts';
import { DAY, Net } from './helpers.ts';

const U = PARAMS.upgrade as { fromHeight: number; maxTxPerBlock: number };
const B = PARAMS.batching as { fromHeight: number; maxAnswersPerBlock: number };
const real = { u: { ...U }, b: { ...B } };
const on = (height = 4) => { U.fromHeight = 4; B.fromHeight = height; };
afterEach(() => { Object.assign(U, real.u); Object.assign(B, real.b); });

/** Blocks with answers and payments in them, some before the batch height. */
function mined(miners = 3, rounds = 4) {
  const net = new Net();
  const keys = Array.from({ length: miners }, () => generateKeyPair());
  for (const k of keys) net.fund(k.address, 100_000_000);
  net.block();
  const held = new Map<string, { round: number; answer: string; salt: string }>();
  let settled = 0;
  while (settled < rounds) {
    const m = net.chain.miningStatus();
    const answer = generatePuzzleWithAnswer(net.chain.puzzleSeed(m.commitRound)!, m.commitRound).plainAnswer;
    for (const k of keys) {
      const h = held.get(k.address);
      if (h && h.round < m.commitRound) {
        assert.ok(net.submit(k.address, k, { type: 'reveal', ...h }).ok);
        held.delete(k.address);
      }
      if (!held.has(k.address)) {
        const salt = randomHex();
        assert.ok(net.submit(k.address, k, { type: 'commit', round: m.commitRound, commitment: makeCommitment(m.commitRound, answer, k.address, salt) }).ok);
        held.set(k.address, { round: m.commitRound, answer, salt });
      }
    }
    net.fund(keys[0].address, 1);
    net.block();
    settled = net.chain.rounds.size;
  }
  return { net, keys, blocks: structuredClone([...net.chain.blocks]) as Block[] };
}
const follow = (net: Net, blocks: Block[], now: number) => { const c = new Chain(net.genesis); for (const b of blocks) c.applyBlock(structuredClone(b), now); return c; };
/** As a node that deleted them sends it. */
const withoutAnswerSignatures = (b: Block): Block => ({ ...b, txs: b.txs.map((t) => (b.height > B.fromHeight && isAnswer(t) ? { ...t, signature: `#${txHash(t)}` } : t)) });
/** The validator signs a changed block, so only the rule under test can stop it. */
function resign(net: Net, b: Block): Block {
  const header = { height: b.height, prevHash: b.prevHash, timestamp: b.timestamp, proposer: b.proposer, txRoot: computeTxRoot(b.txs, b.height), stateRoot: b.stateRoot };
  const bytes = headerBytes(header);
  return { ...header, txs: b.txs, hash: sha3Hex(bytes), signature: sign(net.v.alg, net.v.secretKey, bytes) };
}
function slimFolder(blocks: Block[]) {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-batch-'));
  writeFileSync(join(dir, 'blocks.jsonl'), blocks.map((b) => JSON.stringify(b) + '\n').join(''));
  convertChain(dir, 'slim');
  return dir;
}

test('on the public testnet it starts after block 124,948, and nothing changes until then', () => {
  assert.equal(real.b.fromHeight, 124_948);
  U.fromHeight = 4;
  const { blocks } = mined(2, 3);
  for (const b of blocks) assert.equal(b.txRoot, sha3Hex(b.txs.map(txHash).join('')));
});

test('answers are paid the same, and a node without old signatures gets the same balances', () => {
  on(16);
  const { net, keys, blocks } = mined();
  assert.ok(blocks.some((b) => b.height <= 16 && b.txs.some(isAnswer)) && blocks.some((b) => b.height > 16 && b.txs.some(isAnswer)), 'both sides of the height');
  for (const r of net.chain.rounds.values()) if (r.commits) assert.equal(r.solvers.length, keys.length);
  const soon = net.t + DAY;
  const later = net.t + PARAMS.batching.keepSignaturesMs + DAY;
  const full = follow(net, blocks, soon);
  const pruned = follow(net, blocks.map(withoutAnswerSignatures), later);
  for (const c of [full, pruned]) assert.equal(c.stateRoot(), net.chain.stateRoot());
  // Transactions keep their hashes, so links to them still work.
  const t = blocks.at(-1)!.txs[0] ?? blocks.at(-2)!.txs[0];
  assert.equal(pruned.getTx(txHash(t))?.height, net.chain.getTx(txHash(t))?.height);
});

test('recent answers need their signatures, payments always do, and nothing can be altered', () => {
  on();
  const { net, blocks } = mined();
  const at = blocks.findIndex((b) => b.height > 4 && b.txs.filter(isAnswer).length >= 3 && b.txs.some((t) => !isAnswer(t)));
  const later = net.t + PARAMS.batching.keepSignaturesMs + DAY;
  const before = blocks.slice(0, at);
  const gone = withoutAnswerSignatures(blocks[at]);
  const refuse = (b: Block, now: number, why: RegExp) => {
    const c = follow(net, before, now);
    const root = c.stateRoot();
    assert.throws(() => c.applyBlock(structuredClone(b), now), why);
    assert.equal(c.stateRoot(), root);
  };
  refuse(gone, net.t + DAY, /signatures of recent mining answers are missing/);
  const edit = (f: (b: Block) => void, b = gone) => { const c = structuredClone(b); f(c); return c; };
  const i = gone.txs.findIndex(isAnswer);
  const pay = gone.txs.findIndex((t) => !isAnswer(t));
  refuse(edit((b) => { b.txs[pay].signature = `#${txHash(blocks[at].txs[pay])}`; }), later, /bad txRoot|signature/);
  refuse(edit((b) => { b.txs[i].nonce++; }), later, /bad txRoot/);
  refuse(edit((b) => { b.txs[i].signature = `#${'0'.repeat(64)}`; }), later, /bad txRoot/);
  refuse(edit((b) => { b.txs[i].signature = blocks[at].txs[i].signature; }), later, /some signatures/);
  // A false signature is refused at any age: only a missing one is accepted, and only when it is old.
  const forged = edit((b) => { const s = b.txs[i].signature; b.txs[i].signature = (s[0] === '0' ? '1' : '0') + s.slice(1); }, blocks[at]);
  for (const now of [net.t + DAY, later]) refuse(resign(net, forged), now, /invalid signature/);
  follow(net, [...before, gone], later);
});

test('answers have their own places: a full block of payments does not hold them up, and the other way round', () => {
  on();
  U.maxTxPerBlock = 3;
  B.maxAnswersPerBlock = 2;
  const net = new Net();
  const keys: KeyPair[] = Array.from({ length: 4 }, () => generateKeyPair());
  for (const k of keys) net.fund(k.address, 100_000_000);
  while (net.chain.height < 14) net.block();
  const round = net.chain.miningStatus().commitRound;
  for (let i = 0; i < 5; i++) net.fund(keys[0].address, 1);
  for (const k of keys) assert.ok(net.submit(k.address, k, { type: 'commit', round, commitment: randomHex() }).ok);
  // Its answer has no place in the first block, so its payment after it must wait as well, not be thrown away.
  assert.ok(net.submit(keys[3].address, keys[3], { type: 'transfer', to: keys[0].address, amount: 5 }).ok);
  const kinds = (b: Block) => [b.txs.filter(isAnswer).length, b.txs.filter((t) => !isAnswer(t)).length];
  const made = [net.block(), net.block(), net.block()];
  assert.deepEqual(made.map(kinds), [[2, 3], [2, 3], [0, 0]]);
  assert.equal(net.chain.mempool.length, 0);
  const c = follow(net, structuredClone([...net.chain.blocks]) as Block[], net.t + DAY);
  assert.equal(c.stateRoot(), net.chain.stateRoot());
  // A validator that ignores the limits is refused.
  for (const [limit, why] of [['maxTxPerBlock', /more than 2 transactions/], ['maxAnswersPerBlock', /more than 1 mining answers/]] as const) {
    const o = (limit === 'maxTxPerBlock' ? U : B) as Record<string, number>;
    const was = o[limit]--;
    assert.throws(() => follow(net, structuredClone([...net.chain.blocks]) as Block[], net.t + DAY), why);
    o[limit] = was;
  }
});

test('on disk: answer signatures have their own files, and deleting them loses nothing else', () => {
  on();
  const { net, blocks } = mined();
  const dir = slimFolder(blocks);
  const answers = join(dir, 'signatures', 'answers');
  assert.equal(readdirSync(answers).length, 1);
  const load = () => {
    const store = openBlockFile(dir) as SlimBlockFile;
    const chain = new Chain(net.genesis, store);
    for (const b of store.load()) chain.applyBlock(b, net.t + 30 * DAY, { atomic: false, stored: true, trusted: true, signaturesChecked: true });
    return { chain, store };
  };
  const a = load();
  for (const b of blocks) assert.equal(a.store.text(b.height)!.toString(), JSON.stringify(b));
  assert.equal(a.store.pruneAnswers(net.t + 30 * DAY), 0, 'the newest file is never deleted');
  a.store.close();
});

test('pruning deletes only whole files that are old enough, and the rest of the chain still reads and syncs', () => {
  on();
  const net = new Net();
  const old = Date.now() - 20 * DAY;
  net.t = old;
  net.genesis.timestamp = old;
  net.chain = new Chain(net.genesis);
  const key = generateKeyPair();
  net.fund(key.address, 100_000_000);
  while (net.chain.height < 24) net.block();
  assert.ok(net.submit(key.address, key, { type: 'commit', round: net.chain.miningStatus().commitRound, commitment: randomHex() }).ok);
  const h = net.block().height;
  while (net.chain.height < 1_005) net.block();
  const blocks = structuredClone([...net.chain.blocks]) as Block[];
  const dir = slimFolder(blocks);
  const store = openBlockFile(dir) as SlimBlockFile;
  for (const _ of store.load());
  assert.equal(store.text(h)!.toString(), JSON.stringify(blocks[h - 1]));
  assert.equal(store.pruneAnswers(old + 2 * DAY), 0, 'too young');
  assert.equal(store.pruneAnswers(), 1);
  assert.ok(existsSync(join(dir, 'signatures', '000000001-000001000.sig')), 'payments and blocks keep their signatures');
  const sent = JSON.parse(store.text(h)!.toString()) as Block;
  assert.deepEqual(sent, withoutAnswerSignatures(blocks[h - 1]));
  // A new node takes it, and saves it in turn, in any of the forms.
  const synced = follow(net, JSON.parse(store.json(1, 2_000, 1e9)!.toString()), Date.now());
  assert.equal(synced.stateRoot(), net.chain.stateRoot());
  store.close();
  convertChain(dir, 'plain');
  const plain = openBlockFile(dir);
  const again = new Chain(net.genesis, plain);
  for (const b of plain.load()) again.applyBlock(b, Date.now(), { atomic: false, stored: true });
  assert.equal(again.stateRoot(), net.chain.stateRoot());
  plain.close();
  // Deleted too early (a mistake, or a damaged disk): the block is not passed on as if that were normal.
  const young = slimFolder(blocks.map((b) => b));
  const s2 = openBlockFile(young) as SlimBlockFile;
  for (const _ of s2.load());
  s2.pruneAnswers();
  (PARAMS.batching as { keepSignaturesMs: number }).keepSignaturesMs *= 10;
  assert.equal(s2.text(h), undefined);
  (PARAMS.batching as { keepSignaturesMs: number }).keepSignaturesMs /= 10;
  s2.close();
});

test('the id of an answer covers everything the miner signed', () => {
  on();
  const { blocks } = mined(1, 1);
  const t = blocks.flatMap((b) => b.txs).find(isAnswer)!;
  assert.equal(answerId(t), answerId({ ...t, signature: 'x' }));
  for (const changed of [{ nonce: t.nonce + 1 }, { from: 'x' }, { timestamp: 1 }, { payload: { ...t.payload, round: 9 } }]) assert.notEqual(answerId(t), answerId({ ...t, ...changed } as typeof t));
});
