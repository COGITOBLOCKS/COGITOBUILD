// blocks.slim version 2: addresses and the genesis hash are written once, then named by number.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Chain, type Block } from '../src/core/chain.ts';
import { generateKeyPair } from '../src/core/crypto.ts';
import { PackedBlockFile } from '../src/node/block-file.ts';
import { convertChain } from '../src/node/compact.ts';
import { InternCodec } from '../src/node/intern.ts';
import { openBlockFile } from '../src/node/open-chain.ts';
import { openSlimmed, readSlim, slimVersion, SlimBlockFile } from '../src/node/slim-file.ts';
import { Net } from './helpers.ts';

const LATE = Date.now() + 1e9;
const TRUST = { atomic: false, stored: true, trusted: true, signaturesChecked: true };

function sample(count = 12): { net: Net; blocks: Block[] } {
  const net = new Net();
  const people = [generateKeyPair(), generateKeyPair(), generateKeyPair()];
  for (let i = 0; i < count; i++) {
    net.fund(people[i % 3].address, 1_000 + i);
    if (i > 3) net.submit(people[i % 3].address, people[i % 3], { type: 'transfer', to: people[(i + 1) % 3].address, amount: 1, memo: `to ${people[0].address} 🚀 "genesis":"` });
    net.block();
  }
  return { net, blocks: [...net.chain.blocks] };
}

/** A folder with a version 1 blocks.slim, as nodes have today. */
function oldFolder(blocks: Block[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-intern-'));
  const f = new SlimBlockFile(join(dir, 'blocks.slim'), join(dir, 'signatures'), undefined, 1);
  for (const _ of f.load());
  for (const b of blocks) f.append(b);
  f.close();
  return dir;
}
const slim = (dir: string) => join(dir, 'blocks.slim');

test('codec: any text comes back exactly, and only a read in order teaches it numbers', () => {
  const a = generateKeyPair().address;
  const b = generateKeyPair().address;
  const g = 'ab'.repeat(32);
  const texts = [`{"genesis":"${g}","from":"${a}","memo":"${a}${b}x${g}"}`, `{"genesis":"${g}","to":"${b}","from":"${a}"}`, '{}', '"\\u0003a\\u0004"', `"cog99_${'0'.repeat(64)}_aaaa"`, `"${g}${g}abc"`];
  const w = new InternCodec();
  const parts = texts.map((t) => w.encode(t));
  assert.deepEqual(parts.map((p) => w.decode(p)), texts);
  const r = new InternCodec();
  assert.throws(() => r.decode(parts[1]), /not known/);
  assert.deepEqual(parts.map((p) => r.learn(p)), texts);
  assert.throws(() => r.learn(parts[0]), /twice/);
  // Forgetting a block that was not saved gives the same number to the next newcomer.
  const mark = w.mark();
  const c = generateKeyPair().address;
  const first = w.encode(`"${c}"`);
  w.rollback(mark);
  assert.deepEqual(w.encode(`"${c}"`), first);
});

test('a version 1 file keeps working, and grows, until it is converted', () => {
  const { net, blocks } = sample();
  const dir = oldFolder(blocks.slice(0, 6));
  const store = openBlockFile(dir);
  const chain = new Chain(net.genesis, store);
  for (const b of store.load()) chain.applyBlock(b, LATE, TRUST);
  for (const b of blocks.slice(6)) chain.applyBlock(b, LATE);
  store.close();
  assert.equal(slimVersion(slim(dir)), 1);
  assert.deepEqual([...readSlim(slim(dir))].map((b) => b.hash), blocks.map((b) => b.hash));
});

test('version 1 to 2 with the signatures archived: same blocks, smaller file, original kept', () => {
  const { net, blocks } = sample();
  const dir = oldFolder(blocks);
  const v1 = readFileSync(slim(dir));
  renameSync(join(dir, 'signatures'), join(dir, 'elsewhere'));
  const r = convertChain(dir, 'slim');
  assert.equal(r.blocks, blocks.length);
  assert.ok(r.after < r.before);
  assert.ok(readFileSync(r.original).equals(v1));
  assert.equal(slimVersion(slim(dir)), 2);
  assert.ok(!existsSync(`${slim(dir)}.converting`));
  assert.throws(() => convertChain(dir, 'slim'), /already has/);
  renameSync(join(dir, 'elsewhere'), join(dir, 'signatures'));
  const store = openBlockFile(dir);
  const chain = new Chain(net.genesis, store);
  for (const b of store.load()) chain.applyBlock(b, LATE, TRUST);
  assert.equal(chain.stateRoot(), net.chain.stateRoot());
  for (const b of blocks) {
    assert.equal(store.text(b.height)!.toString(), JSON.stringify(b));
    assert.equal(store.header(b.height)!.bytes, JSON.stringify(b).length);
    b.txs.forEach((t, i) => assert.equal(store.tx(b.height, i)!.from, t.from));
  }
  // A full check of every signature, as a new validator does it.
  const fresh = new Chain(net.genesis);
  for (const b of JSON.parse(store.json(1, 100, 1e9)!.toString()) as Block[]) fresh.applyBlock(b, LATE);
  assert.equal(fresh.tipHash, net.chain.tipHash);
  store.close();
});

test('a damaged block never turns into somebody else’s address', () => {
  const { blocks } = sample();
  const dir = oldFolder(blocks);
  convertChain(dir, 'slim');
  const whole = readFileSync(slim(dir));
  let refused = 0;
  for (let at = 40; at < whole.length; at += Math.ceil(whole.length / 60)) {
    const bad = Buffer.from(whole);
    bad[at] ^= 0x10;
    const path = join(dir, 'bad.slim');
    writeFileSync(path, bad);
    const f = openSlimmed(path);
    for (const span of f.spans()) {
      if (!span.text) { refused++; continue; }
      const b = JSON.parse(span.text) as Block;
      b.txs.forEach((t, i) => assert.equal(t.from, blocks[b.height - 1].txs[i].from));
    }
    f.close();
  }
  assert.ok(refused >= 60);
});

test('a version that does not know the new form refuses it instead of misreading it', () => {
  const { blocks } = sample(4);
  const dir = oldFolder(blocks);
  convertChain(dir, 'slim');
  const size = statSync(slim(dir)).size;
  assert.throws(() => new PackedBlockFile(slim(dir), undefined, 'COGSLM1\n'), /not the kind of chain file/);
  assert.equal(statSync(slim(dir)).size, size);
  assert.equal(readdirSync(join(dir, 'signatures')).length, 1);
});
