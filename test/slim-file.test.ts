// blocks.slim: the chain without its signatures, which are kept in files of their own.
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Chain, type Block } from '../src/core/chain.ts';
import { generateKeyPair } from '../src/core/crypto.ts';
import { txHash } from '../src/core/tx.ts';
import type { DiskIo } from '../src/node/block-file.ts';
import { convertChain } from '../src/node/compact.ts';
import { openBlockFile } from '../src/node/open-chain.ts';
import { fullTxChars, isArchived, readSlim, SlimBlockFile } from '../src/node/slim-file.ts';
import { SignatureArchive } from '../src/node/signature-archive.ts';
import { Net } from './helpers.ts';

const LATE = Date.now() + 1e9;

function sample(count = 9): { net: Net; blocks: Block[] } {
  const net = new Net();
  const a = generateKeyPair();
  const b = generateKeyPair();
  for (let i = 0; i < count; i++) {
    if (i % 3 !== 2) net.fund(a.address, 1_000 + i);
    if (i % 3 === 1) net.submit(a.address, a, { type: 'transfer', to: b.address, amount: 1, memo: 'café 🚀 "txs":[' });
    net.block();
  }
  return { net, blocks: [...net.chain.blocks] };
}

/** A data folder with the blocks converted to the slim form. */
function slimFolder(blocks: Block[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-slim-'));
  writeFileSync(join(dir, 'blocks.jsonl'), blocks.map((b) => JSON.stringify(b) + '\n').join(''));
  convertChain(dir, 'slim');
  return dir;
}

function open(net: Net, dir: string, io?: DiskIo, onTorn?: (n: number) => void) {
  const store = openBlockFile(dir, io);
  const chain = new Chain(net.genesis, store);
  for (const b of store.load(onTorn)) chain.applyBlock(b, LATE, { atomic: false, stored: true, trusted: true, signaturesChecked: true });
  return { chain, store };
}
const sigFile = (dir: string) => join(dir, 'signatures', readdirSync(join(dir, 'signatures'))[0]);

test('converting to slim keeps every byte, and back again gives the original file', () => {
  const { net, blocks } = sample();
  const dir = slimFolder(blocks);
  const original = readFileSync(join(dir, 'blocks.jsonl.original'));
  const { chain, store } = open(net, dir);
  assert.ok(store instanceof SlimBlockFile);
  for (const b of blocks) assert.equal(store.text(b.height)!.toString(), JSON.stringify(b));
  assert.equal(store.json(1, 100, 1e9)!.toString(), JSON.stringify(blocks));
  assert.equal(chain.stateRoot(), net.chain.stateRoot());
  store.close();
  assert.ok(statSync(join(dir, 'blocks.slim')).size < original.length / 3); // a small sample: most of its accounts bring a new key
  convertChain(dir, 'plain');
  assert.ok(readFileSync(join(dir, 'blocks.jsonl')).equals(original));
});

test('with the signatures archived, the state, history and transaction hashes are all still there', () => {
  const { net, blocks } = sample();
  const dir = slimFolder(blocks);
  renameSync(sigFile(dir), join(dir, 'archived.sig'));
  const { chain, store } = open(net, dir);
  assert.equal(chain.tipHash, net.chain.tipHash);
  assert.equal(chain.stateRoot(), net.chain.stateRoot());
  for (const b of blocks) {
    assert.equal(store.text(b.height), undefined);
    assert.equal(store.json(b.height, 5, 1e9), undefined);
    assert.ok(isArchived(store.block(b.height)!.signature));
    assert.equal(store.header(b.height)!.bytes, JSON.stringify(b).length);
    for (const t of b.txs) {
      const found = chain.getTx(txHash(t))!;
      assert.deepEqual({ ...found.tx, signature: '' }, { ...t, signature: '' });
      assert.equal(fullTxChars(found.tx), JSON.stringify(t).length);
    }
  }
  // Putting the file back brings the full blocks back, without a restart.
  renameSync(join(dir, 'archived.sig'), join(dir, 'signatures', '000000001-000001000.sig'));
  assert.equal(store.text(5)!.toString(), JSON.stringify(blocks[4]));
  store.close();
  assert.deepEqual([...readSlim(join(dir, 'blocks.slim'))].map((b) => b.hash), blocks.map((b) => b.hash));
});

test('new blocks are checked in full, saved in both files, and survive a restart', () => {
  const { net, blocks } = sample();
  const dir = slimFolder(blocks.slice(0, 5));
  const first = open(net, dir);
  const forged = structuredClone(blocks[6]);
  forged.txs[0].signature = forged.txs[0].signature.replace(/^../, (x) => (x === '00' ? '01' : '00'));
  first.chain.applyBlock(blocks[5], LATE);
  assert.throws(() => first.chain.applyBlock(forged, LATE));
  // A block that claims its signatures are archived is not accepted from outside.
  const stripped = { ...blocks[6], signature: '#', txs: blocks[6].txs.map((t) => ({ ...t, signature: `#${txHash(t)}` })) };
  assert.throws(() => first.chain.applyBlock(stripped, LATE));
  for (const b of blocks.slice(6)) first.chain.applyBlock(b, LATE);
  first.store.close();
  const again = open(net, dir);
  for (const b of blocks) assert.equal(again.store.text(b.height)!.toString(), JSON.stringify(b));
  again.store.close();
});

test('changed or damaged signatures are never handed out', () => {
  const { net, blocks } = sample();
  const dir = slimFolder(blocks);
  const { store } = open(net, dir);
  const bytes = readFileSync(sigFile(dir));
  bytes[bytes.length - 20] ^= 1; // in the last block
  writeFileSync(sigFile(dir), bytes);
  assert.equal(store.text(blocks.length), undefined);
  assert.ok(store.text(blocks.length - 1));
  store.close();
});

test('a stop at any point while saving loses nothing that was accepted', () => {
  const { net, blocks } = sample();
  // Signatures written (whole, or cut off), block not: the next save replaces them.
  for (const cut of [0, 1, 700]) {
    const dir = slimFolder(blocks.slice(0, 6));
    const size = statSync(join(dir, 'blocks.slim')).size;
    const { chain, store } = open(net, dir);
    chain.applyBlock(blocks[6], LATE);
    store.close();
    truncateSync(join(dir, 'blocks.slim'), size + (cut ? 9 : 0));
    truncateSync(sigFile(dir), statSync(sigFile(dir)).size - cut);
    let torn = 0;
    const next = open(net, dir, undefined, (n) => (torn = n));
    assert.equal(torn, cut ? 9 : 0);
    assert.equal(next.chain.height, 6);
    for (const b of blocks.slice(6)) next.chain.applyBlock(b, LATE);
    for (const b of blocks) assert.equal(next.store.text(b.height)!.toString(), JSON.stringify(b));
    next.store.close();
  }
});

test('a full disk stops the block, and it can be saved later', () => {
  const { net, blocks } = sample();
  // Fail on the 1st write (signatures), then on the 2nd (the block).
  for (const failAt of [1, 2]) {
    const dir = slimFolder(blocks.slice(0, 6));
    let left = Infinity;
    const io: DiskIo = {
      write(fd, d, o, l, p) {
        if (--left === 0) {
          writeSync(fd, d, o, Math.min(50, l), p);
          throw new Error('ENOSPC');
        }
        return writeSync(fd, d, o, l, p);
      },
      fsync() {},
    };
    const { chain, store } = open(net, dir, io);
    left = failAt;
    assert.throws(() => chain.applyBlock(blocks[6], LATE), /cannot save block 7/);
    assert.equal(chain.height, 6);
    left = Infinity;
    for (const b of blocks.slice(6)) chain.applyBlock(b, LATE);
    store.close();
    const again = open(net, dir);
    for (const b of blocks) assert.equal(again.store.text(b.height)!.toString(), JSON.stringify(b));
    again.store.close();
  }
});

test('blocks past a thousand go to a new signatures file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-slim-'));
  const store = new SlimBlockFile(join(dir, 'blocks.slim'), join(dir, 'signatures'), { write: writeSync, fsync() {} });
  for (const _ of store.load());
  const { blocks } = sample(1);
  for (let h = 1; h <= 2_001; h++) store.append({ ...blocks[0], height: h, signature: h.toString(16).padStart(8, '0') });
  assert.deepEqual(readdirSync(join(dir, 'signatures')).sort(), ['000000001-000001000.sig', '000001001-000002000.sig', '000002001-000003000.sig']);
  for (const h of [1, 1_000, 1_001, 2_000, 2_001]) assert.equal(store.block(h)!.signature, h.toString(16).padStart(8, '0'));
  store.close();
});

test('a conversion refuses a chain whose signatures are archived, and changes nothing', () => {
  const { blocks } = sample();
  const dir = slimFolder(blocks);
  renameSync(sigFile(dir), join(dir, 'archived.sig'));
  renameSync(join(dir, 'blocks.jsonl.original'), join(dir, 'old'));
  assert.throws(() => convertChain(dir, 'plain'), /archived/);
  assert.ok(existsSync(join(dir, 'blocks.slim')) && !existsSync(join(dir, 'blocks.jsonl')));
  appendFileSync(join(dir, 'blocks.jsonl'), '');
  assert.throws(() => openBlockFile(dir), /blocks.jsonl and blocks.slim/);
});

test('an archived file comes back on request, and a new node can check every signature again', async () => {
  const { net, blocks } = sample();
  const dir = slimFolder(blocks);
  const bytes = readFileSync(sigFile(dir));
  renameSync(sigFile(dir), join(dir, 'archived.sig'));
  const { store } = open(net, dir);
  const asked: string[] = [];
  let answer = () => new Response(bytes);
  const get = (async (url: string, init: RequestInit) => {
    asked.push(url);
    if (url.startsWith('http://metadata')) return Response.json({ access_token: 'T', expires_in: 3600 });
    assert.equal((init.headers as Record<string, string>).authorization, 'Bearer T');
    return answer();
  }) as unknown as typeof fetch;
  const archive = new SignatureArchive(dir, get, 0);
  assert.equal(await archive.bring(1), false); // no archive set
  assert.equal(asked.length, 0);
  writeFileSync(join(dir, 'archive.txt'), 'gs://my-bucket\n');
  answer = () => new Response('no', { status: 404 });
  assert.equal(await archive.bring(1), false);
  answer = () => new Response('no', { status: 500 });
  await assert.rejects(archive.bring(1), /500/);
  assert.equal(store.json(1, 100, 1e9), undefined);
  answer = () => new Response(bytes);
  assert.deepEqual(await Promise.all([archive.bring(1), archive.bring(2)]), [true, true]); // one download
  assert.equal(asked.filter((u) => u === 'https://storage.googleapis.com/my-bucket/signatures/000000001-000001000.sig').length, 3);
  // A flood of requests for different files does not become a flood of downloads.
  const spaced = new SignatureArchive(dir, get);
  await spaced.bring(1);
  await assert.rejects(spaced.bring(1_001), /busy/);
  const fresh = new Chain(net.genesis);
  for (const b of JSON.parse(store.json(1, 100, 1e9)!.toString()) as Block[]) fresh.applyBlock(b, LATE); // full check
  assert.equal(fresh.tipHash, net.chain.tipHash);
  store.close();
});
