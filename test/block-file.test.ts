// Blocks live on disk, not in memory: a block counts only once it is saved, a failed write never
// leaves a hole, a cut-off last line is dropped, and a file with holes can be rebuilt from a follower.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { generateKeyPair } from '../src/core/crypto.ts';
import { Chain, type Block } from '../src/core/chain.ts';
import { txHash } from '../src/core/tx.ts';
import { BlockFile, PackedBlockFile, type DiskIo } from '../src/node/block-file.ts';
import { openBlockFile } from '../src/node/open-chain.ts';
import { convertChain } from '../src/node/compact.ts';
import { pack, unpack } from '../src/node/pack.ts';
import { repairChain } from '../src/node/repair.ts';
import { Net } from './helpers.ts';

const tmp = () => join(mkdtempSync(join(tmpdir(), 'cogita-blocks-')), 'blocks.jsonl');
const LATE = Date.now() + 1e9;

/** A chain with empty and busy blocks, and a memo whose bytes and characters differ. */
function sample(count = 9): { net: Net; blocks: Block[] } {
  const net = new Net();
  const a = generateKeyPair();
  const b = generateKeyPair();
  for (let i = 0; i < count; i++) {
    if (i % 3 !== 2) net.fund(a.address, 1_000 + i);
    if (i % 3 === 1) {
      net.fund(b.address, 7);
      net.submit(a.address, a, { type: 'transfer', to: b.address, amount: 1, memo: 'café 🚀 "txs":[' });
    }
    net.block();
  }
  return { net, blocks: [...net.chain.blocks] };
}
const save = (file: string, blocks: Block[]) => writeFileSync(file, blocks.map((b) => JSON.stringify(b) + '\n').join(''));

function open(net: Net, file: string, io?: DiskIo, onTorn?: (n: number) => void): { chain: Chain; store: BlockFile } {
  const store = new BlockFile(file, io);
  const chain = new Chain(net.genesis, store);
  for (const b of store.load(onTorn)) chain.applyBlock(b, LATE, { atomic: false, stored: true });
  return { chain, store };
}

/** A disk that can be switched to fail part-way through a write, or at the flush. */
function flakyDisk() {
  const d = { fail: '' as '' | 'write' | 'fsync', io: null as unknown as DiskIo };
  d.io = {
    write(fd, data, off, len, pos) {
      if (d.fail !== 'write') return writeSync(fd, data, off, len, pos);
      if (off === 0) return writeSync(fd, data, 0, Math.min(100, len), pos);
      throw new Error('ENOSPC: no space left on device');
    },
    fsync() {
      if (d.fail === 'fsync') throw new Error('EIO: i/o error');
    },
  };
  return d;
}

test('block file: gives back exactly what an earlier version saved', () => {
  const { net, blocks } = sample();
  assert.ok(blocks.some((b) => b.txs.length > 1) && blocks.some((b) => !b.txs.length));
  const file = tmp();
  save(file, blocks);
  const before = readFileSync(file);
  const { chain, store } = open(net, file);
  assert.deepEqual(readFileSync(file), before, 'loading changes nothing');
  assert.equal(chain.stateRoot(), net.chain.stateRoot());
  assert.equal(chain.tipHash, net.chain.tipHash);
  for (const b of blocks) {
    assert.deepEqual(chain.getBlock(b.height), b);
    assert.equal(store.txCount(b.height), b.txs.length);
    const { txs, ...header } = b;
    assert.deepEqual(store.header(b.height), { ...header, txCount: txs.length, bytes: JSON.stringify(b).length });
    b.txs.forEach((tx) => assert.deepEqual(chain.getTx(txHash(tx)), { tx, height: b.height, timestamp: b.timestamp }));
    assert.equal(store.tx(b.height, b.txs.length), undefined);
  }
  assert.equal(chain.getBlock(0), undefined);
  assert.equal(chain.getBlock(blocks.length + 1), undefined);
  assert.throws(() => chain.blocks, /not kept in memory/);
});

test('block file: new blocks are written in the same format', () => {
  const { net, blocks } = sample();
  const file = tmp();
  save(file, blocks.slice(0, 4));
  const { chain } = open(net, file);
  for (const b of blocks.slice(4)) chain.applyBlock(b, LATE);
  const old = tmp();
  save(old, blocks);
  assert.deepEqual(readFileSync(file), readFileSync(old));
  assert.deepEqual(chain.getBlock(7), blocks[6]);
});

test('block file: ranges stop at the block count, the chain tip and the size limit', () => {
  const { net, blocks } = sample();
  const file = tmp();
  save(file, blocks);
  const { store } = open(net, file);
  const range = (from: number, limit: number, max = 1e9) => JSON.parse(store.json(from, limit, max)!.toString()) as Block[];
  assert.deepEqual(range(3, 4), blocks.slice(2, 6));
  assert.deepEqual(range(8, 100), blocks.slice(7));
  assert.deepEqual(range(99, 10), []);
  assert.deepEqual(range(2, 100, 1), [blocks[1]], 'always at least one block, or a follower could never pass a big one');
  const two = JSON.stringify(blocks[0]).length + JSON.stringify(blocks[1]).length;
  assert.equal(range(1, 100, two + 50).length, 2);
});

for (const kind of ['write', 'fsync'] as const) {
  test(`validator: a failed ${kind} pauses the chain, then the same block is saved with no gap`, () => {
    const net = new Net();
    const u = generateKeyPair();
    const file = tmp();
    const disk = flakyDisk();
    const { chain } = open(net, file, disk.io);
    net.chain = chain;
    net.block();
    net.fund(u.address, 500);
    const size = statSync(file).size;
    disk.fail = kind;
    for (let i = 0; i < 3; i++) {
      assert.throws(() => net.block(), /cannot save block 2/);
      assert.equal(chain.height, 1);
      assert.equal(chain.getBlock(2), undefined, 'an unsaved block is never shown to anyone');
      assert.ok(chain.waitingToSave);
      assert.equal(statSync(file).size, size, 'no partial line stays behind');
    }
    disk.fail = '';
    const b = net.block();
    assert.equal(b.height, 2);
    assert.equal(b.txs.length, 1);
    assert.ok(!chain.waitingToSave);
    assert.equal(chain.getAccount(u.address).balance, 500, 'applied once, however often the write was retried');
    net.block();
    const again = open(net, file);
    assert.equal(again.chain.height, 3);
    assert.equal(again.chain.stateRoot(), chain.stateRoot());
  });
}

test('validator: takes no transactions while a block is waiting to be saved', () => {
  const net = new Net();
  const disk = flakyDisk();
  const { chain } = open(net, tmp(), disk.io);
  net.chain = chain;
  disk.fail = 'write';
  assert.throws(() => net.block());
  const r = chain.submitTx({} as never);
  assert.ok(!r.ok && /cannot save blocks/.test(r.error));
});

test('follower: a block that cannot be saved leaves the state as it was, and applies later', () => {
  const { net, blocks } = sample();
  const disk = flakyDisk();
  const { chain } = open(net, tmp(), disk.io);
  for (const b of blocks.slice(0, 4)) chain.applyBlock(b, LATE);
  const root = chain.stateRoot();
  disk.fail = 'write';
  assert.throws(() => chain.applyBlock(blocks[4], LATE), /cannot save block 5/);
  assert.equal(chain.height, 4);
  assert.equal(chain.stateRoot(), root);
  disk.fail = '';
  for (const b of blocks.slice(4)) chain.applyBlock(b, LATE);
  assert.equal(chain.stateRoot(), net.chain.stateRoot());
});

test('restart: a last line cut off at any point is dropped and kept aside', () => {
  const { net, blocks } = sample(5);
  const last = JSON.stringify(blocks[4]);
  for (const cut of [1, 50, Math.floor(last.length / 2), last.length - 1]) {
    const file = tmp();
    save(file, blocks.slice(0, 4));
    const size = statSync(file).size;
    appendFileSync(file, last.slice(0, cut));
    let torn = 0;
    const { chain } = open(net, file, undefined, (n) => (torn = n));
    assert.equal(chain.height, 4);
    assert.ok(torn > 0);
    assert.equal(statSync(file).size, size);
    assert.ok(existsSync(`${file}.torn`));
    chain.applyBlock(blocks[4], LATE);
    assert.equal(open(net, file).chain.tipHash, blocks[4].hash);
  }
});

test('restart: a complete last block that only lacks its line ending is kept', () => {
  const { net, blocks } = sample(5);
  const file = tmp();
  save(file, blocks.slice(0, 3));
  appendFileSync(file, JSON.stringify(blocks[3]));
  const { chain } = open(net, file);
  assert.equal(chain.height, 4);
  chain.applyBlock(blocks[4], LATE);
  assert.equal(open(net, file).chain.tipHash, blocks[4].hash);
});

test('restart: a hole or an unreadable block stops the node and changes nothing', () => {
  const { net, blocks } = sample(9);
  const hole = tmp();
  save(hole, blocks.filter((b) => b.height !== 5 && b.height !== 6));
  const before = readFileSync(hole);
  assert.throws(() => open(net, hole), /expected block 5, found block 7/);
  assert.deepEqual(readFileSync(hole), before);
  const bad = tmp();
  writeFileSync(bad, blocks.map((b) => (b.height === 3 ? '{"height":3,' : JSON.stringify(b)) + '\n').join(''));
  assert.throws(() => open(net, bad), /block 3 is unreadable/);
});

test('repair: missing, damaged and lost last blocks come back from another node', async () => {
  const { net, blocks } = sample(9);
  const file = tmp();
  // 4 unreadable, 5 and 6 missing, 9 lost from the end
  writeFileSync(file, blocks.filter((b) => ![5, 6, 9].includes(b.height)).map((b) => (b.height === 4 ? '\0\0\0' : JSON.stringify(b)) + '\n').join(''));
  const damaged = readFileSync(file);
  const r = await repairChain(net.genesis, file, async (h) => structuredClone(blocks.slice(h - 1, h + 1)));
  assert.deepEqual({ height: r.height, fetched: r.fetched, skipped: r.skipped }, { height: 9, fetched: 4, skipped: 1 });
  assert.deepEqual(readFileSync(r.backup), damaged);
  const whole = tmp();
  save(whole, blocks);
  assert.deepEqual(readFileSync(file), readFileSync(whole));
  assert.equal(open(net, file).chain.stateRoot(), net.chain.stateRoot());
});

test('repair: a dishonest or incomplete source changes nothing', async () => {
  const { net, blocks } = sample(9);
  const file = tmp();
  save(file, blocks.filter((b) => b.height !== 5));
  const before = readFileSync(file);
  const forged = { ...blocks[4], signature: blocks[3].signature };
  await assert.rejects(repairChain(net.genesis, file, async () => [forged]), /signature/);
  await assert.rejects(repairChain(net.genesis, file, async () => []), /block 5 is missing here/);
  await assert.rejects(repairChain(net.genesis, file, null), /no other node was given/);
  assert.deepEqual(readFileSync(file), before);
});

// ---- packed form (blocks.cog) ----

function packed(blocks: Block[]): string {
  const file = tmp();
  save(file, blocks);
  convertChain(dirname(file), 'packed');
  return join(dirname(file), 'blocks.cog');
}
function openPacked(net: Net, file: string, io?: DiskIo) {
  const store = new PackedBlockFile(file, io);
  const chain = new Chain(net.genesis, store);
  for (const b of store.load()) chain.applyBlock(b, LATE, { atomic: false, stored: true });
  return { chain, store };
}

const FROZEN = '07000000c3b403c3e45a000123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

test('pack: any JSON text comes back exactly', () => {
  const hex = 'a1'.repeat(4627);
  for (const s of ['', '{}', hex, hex + 'f', hex.toUpperCase(), `{"a":"${hex}","b":"${'0'.repeat(15)}","c":"${'1'.repeat(17)}","memo":"é🚀 \\u0001 \\\\ ${'9'.repeat(33)}"}`, JSON.stringify({ m: '\x01w\x02' })]) assert.equal(unpack(pack(s)), s);
  assert.ok(pack(hex).length < hex.length / 2 + 20);
});

test('pack: the format is frozen (existing files must stay readable)', () => {
  const text = '{"type":"commit","commitment":"' + '0123456789abcdef'.repeat(4) + '"}';
  assert.equal(unpack(Buffer.from(FROZEN, 'hex')), text);
});

test('packed file: half the size, and every read gives the same answer as the plain one', () => {
  const { net, blocks } = sample();
  const plainFile = tmp();
  save(plainFile, blocks);
  const file = packed(blocks);
  assert.ok(statSync(file).size < 0.52 * statSync(plainFile).size, `${statSync(file).size} of ${statSync(plainFile).size}`);
  const a = open(net, plainFile);
  const b = openPacked(net, file);
  assert.equal(b.chain.stateRoot(), a.chain.stateRoot());
  for (let h = 0; h <= blocks.length + 1; h++) {
    assert.deepEqual(b.store.text(h), a.store.text(h));
    assert.deepEqual(b.store.block(h), a.store.block(h));
    assert.deepEqual(b.store.header(h), a.store.header(h));
    assert.equal(b.store.timestamp(h), a.store.timestamp(h));
    for (let i = -1; i <= a.store.txCount(h); i++) assert.deepEqual(b.store.tx(h, i), a.store.tx(h, i));
  }
  for (const max of [1, 30_000, 1e9]) assert.deepEqual(b.store.json(2, 5, max), a.store.json(2, 5, max));
});

test('packed file: keeps growing, survives failed writes and restarts, and converts back exactly', () => {
  const { net, blocks } = sample();
  const file = packed(blocks.slice(0, 4));
  const disk = flakyDisk();
  const { chain, store } = openPacked(net, file, disk.io);
  for (const kind of ['write', 'fsync'] as const) {
    disk.fail = kind;
    assert.throws(() => chain.applyBlock(blocks[4], LATE), /cannot save block 5/);
  }
  disk.fail = '';
  for (const b of blocks.slice(4)) chain.applyBlock(b, LATE);
  store.close();
  assert.ok(openBlockFile(dirname(file)) instanceof PackedBlockFile);
  assert.equal(openPacked(net, file).chain.stateRoot(), net.chain.stateRoot());
  convertChain(dirname(file), 'plain');
  const whole = tmp();
  save(whole, blocks);
  assert.deepEqual(readFileSync(join(dirname(file), 'blocks.jsonl')), readFileSync(whole));
});

test('packed file: a record cut off at any point is dropped; damage earlier stops the node', async () => {
  const { net, blocks } = sample(5);
  const four = readFileSync(packed(blocks.slice(0, 4)));
  const five = readFileSync(packed(blocks));
  const file = join(dirname(tmp()), 'blocks.cog');
  for (const cut of [1, 7, 8, 9, 15, 16, 17, 500, five.length - four.length - 1]) {
    writeFileSync(file, five.subarray(0, four.length + cut));
    const { chain } = openPacked(net, file);
    assert.equal(chain.height, 4, `cut at ${cut}`);
    assert.equal(statSync(file).size, four.length);
    chain.applyBlock(blocks[4], LATE);
    assert.deepEqual(readFileSync(file), five);
  }
  const zeros = Buffer.from(five);
  zeros.fill(0, four.length + 100); // full length on disk, contents never arrived
  writeFileSync(file, zeros);
  assert.equal(openPacked(net, file).chain.height, 4);
  // One flipped bit anywhere in an earlier record, its marker and length included, is never taken for a cut-off end.
  let bad = five;
  for (const at of [8, 15, 16, 19, 20, 24, 200]) {
    bad = Buffer.from(five);
    bad[at] ^= 1;
    writeFileSync(file, bad);
    assert.throws(() => openPacked(net, file), /block 1 is unreadable/, `bit flipped at ${at}`);
    assert.deepEqual(readFileSync(file), bad);
  }
  const r = await repairChain(net.genesis, file, async (h) => structuredClone(blocks.slice(h - 1, h)));
  assert.deepEqual([r.height, r.fetched, r.skipped], [5, 1, 1]);
  assert.deepEqual(readFileSync(file), five);
});

test('compact: refuses a broken chain or an existing target, and leaves everything as it was', () => {
  const { blocks } = sample(5);
  const file = tmp();
  save(file, blocks.filter((b) => b.height !== 3));
  const before = readFileSync(file);
  assert.throws(() => convertChain(dirname(file), 'packed'), /expected block 3/);
  assert.deepEqual(readFileSync(file), before);
  assert.ok(!existsSync(join(dirname(file), 'blocks.cog')));
  writeFileSync(join(dirname(file), 'blocks.cog'), '');
  assert.throws(() => convertChain(dirname(file), 'packed'), /has blocks.jsonl and blocks.cog/);
  assert.throws(() => openBlockFile(dirname(file)), /blocks.jsonl and blocks.cog/);
});
