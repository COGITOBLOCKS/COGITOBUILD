// Faster signature checks and packed blocks between nodes. Neither may change what a node accepts.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import test from 'node:test';
import { ml_dsa65, ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { Chain, type Block } from '../src/core/chain.ts';
import { addressFromPublicKey, generateKeyPair, hexToBytes, mldsaBackendName, setMLDSABackend, sign, utf8ToBytes, verify, type MlDsaAlg } from '../src/core/crypto.ts';
import { enableNativeMLDSA, nativeStatus, nativeVerify } from '../src/core/native-mldsa.ts';
import { PARAMS } from '../src/core/params.ts';
import { checkTxStateless, signingBytes, type Tx } from '../src/core/tx.ts';
import { packBlocks, unpackBlocks } from '../src/node/packed-blocks.ts';
import { SignatureWorkers } from '../src/node/signature-workers.ts';
import { Net, newAccount } from './helpers.ts';

const texts = (blocks: Block[]) => blocks.map((b) => Buffer.from(JSON.stringify(b)));
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** A chain with new accounts, linked keys used in the same blocks that add them, and payments. */
function busy() {
  const net = new Net();
  const people = Array.from({ length: 12 }, () => ({ ...newAccount(), device: generateKeyPair() }));
  for (const [i, p] of people.entries()) {
    net.fund(p.root.address, 1_000_000);
    if (i % 6 === 5) net.block();
  }
  net.block();
  for (const p of people) assert.ok(net.submit(p.root.address, p.root, { type: 'key_add', role: 'device', alg: p.device.alg, publicKey: p.device.publicKey }).ok);
  net.block();
  for (let i = 0; i < 2; i++) {
    for (const p of people) assert.ok(net.submit(p.root.address, p.device, { type: 'transfer', to: people[0].root.address, amount: 5, memo: 'café \u0001"\\' }).ok);
    net.block();
  }
  return { net, blocks: copy([...net.chain.blocks]) as Block[] };
}

test('OpenSSL and noble accept exactly the same signatures', { skip: !nativeStatus.enabled && 'this Node.js has no ML-DSA of its own' }, () => {
  const libs: Record<MlDsaAlg, { verify(s: Uint8Array, m: Uint8Array, k: Uint8Array): boolean }> = { 'ML-DSA-87': ml_dsa87, 'ML-DSA-65': ml_dsa65 };
  const layout = { 'ML-DSA-87': { hints: 64 + 7 * 640, omega: 75, k: 8 }, 'ML-DSA-65': { hints: 48 + 5 * 640, omega: 55, k: 6 } };
  assert.match(mldsaBackendName(), /OpenSSL/);
  for (const alg of ['ML-DSA-87', 'ML-DSA-65'] as const) for (let round = 0; round < 12; round++) {
    const k = generateKeyPair(alg);
    const pk = hexToBytes(k.publicKey);
    const msg = utf8ToBytes(`message ${round}`);
    const good = hexToBytes(sign(alg, k.secretKey, msg));
    const { hints, omega, k: rows } = layout[alg];
    const used = good[hints + omega + rows - 1];
    const edit = (f: (s: Uint8Array) => void) => { const s = good.slice(); f(s); return s; };
    const cases: [string, Uint8Array, Uint8Array][] = [
      ['challenge', edit((s) => { s[round] ^= 1; }), pk],
      ['response', edit((s) => { s[200 + round * 97] ^= 1 << (round % 8); }), pk],
      ['unused hint not zero', edit((s) => { s[hints + omega - 1] ^= 1; }), pk],
      ['hints out of order', edit((s) => { const e = s[hints + omega]; if (e > 1) [s[hints], s[hints + 1]] = [s[hints + 1], s[hints]]; else s[hints] ^= 1; }), pk],
      ['one hint twice', edit((s) => { s[hints + 1] = s[hints]; }), pk],
      ['one hint too many', edit((s) => { s[hints + used] = s[hints + used - 1]; s[hints + omega + rows - 1]++; }), pk],
      ['count over the limit', edit((s) => { s[hints + omega + rows - 1] = omega + 1; }), pk],
      ['too short', good.slice(0, -1), pk],
      ['too long', new Uint8Array([...good, 0]), pk],
      ['zeros', new Uint8Array(good.length), pk],
      ['other key', good, pk.map((b, i) => (i === round ? b ^ 1 : b))],
      ['short key', good, pk.slice(0, -1)],
      ['long key', good, new Uint8Array([...pk, 0])],
    ];
    assert.ok(nativeVerify(alg, pk, msg, good) && libs[alg].verify(good, msg, pk));
    for (const [what, s, key] of cases) {
      let noble = false;
      try { noble = libs[alg].verify(s, msg, key); } catch { /* refused */ }
      assert.equal(nativeVerify(alg, key, msg, s), false, `${alg} native: ${what}`);
      assert.equal(noble, false, `${alg} noble: ${what}`);
    }
  }
});

test('noble has the last word when a faster check refuses', () => {
  const k = generateKeyPair();
  const msg = utf8ToBytes('hello');
  const sig = sign(k.alg, k.secretKey, msg);
  const no = () => { throw new Error('not used'); };
  try {
    setMLDSABackend({ name: 'refuses all', publicKeyFromSeed: no, signWithSeed: no, verify: () => false });
    assert.ok(verify(k.alg, k.publicKey, msg, sig));
  } finally {
    enableNativeMLDSA();
  }
});

test('other threads check nearly every signature first, also with keys added in the same blocks', async () => {
  const { net, blocks } = busy();
  const workers = new SignatureWorkers(3);
  const f = new Chain(net.genesis);
  const all = blocks.reduce((n, b) => n + b.txs.length, 0);
  assert.equal(await workers.check(f, blocks), all);
  for (const b of blocks) f.applyBlock(b, net.t + 60_000);
  assert.equal(f.stateRoot(), net.chain.stateRoot());
  workers.close();
});

test('a head start never lets a bad signature through', async () => {
  const { net, blocks } = busy();
  const at = blocks.length - 1;
  const other = generateKeyPair();
  const spoil: [string, (b: Block) => void][] = [
    ['changed', (b) => { const s = b.txs[3].signature; b.txs[3].signature = (s[0] === '0' ? '1' : '0') + s.slice(1); }],
    ['another key', (b) => { b.txs[3].signature = sign(other.alg, other.secretKey, utf8ToBytes('x')); }],
    ['not hex', (b) => { b.txs[3].signature = `zz${b.txs[3].signature.slice(2)}`; }],
  ];
  const workers = new SignatureWorkers(2);
  for (const [what, f] of spoil) {
    const bad = copy(blocks);
    f(bad[at]);
    const c = new Chain(net.genesis);
    for (const b of bad.slice(0, at)) c.applyBlock(b, net.t + 60_000);
    assert.equal(await workers.check(c, [bad[at]]), bad[at].txs.length - 1, what);
    // Past the root and block signature checks, straight to the transaction.
    const why = (c as unknown as { processTx(t: unknown, h: number, at: number, apply: boolean): string | null }).processTx(bad[at].txs[3], bad[at].height, bad[at].timestamp, false);
    assert.equal(why, 'invalid signature', what);
    assert.throws(() => c.applyBlock(bad[at], net.t + 60_000));
  }
  // A key with a byte too many has an address of its own, and OpenSSL would ignore that byte.
  const k = generateKeyPair();
  const long = `${k.publicKey}00`;
  const unsigned = { chainId: PARAMS.chainId, genesis: blocks[1].txs[0].genesis, from: addressFromPublicKey(long, k.alg), alg: k.alg, publicKey: long, nonce: 0, timestamp: 1, payload: { type: 'unstake' as const, amount: 1_000_000_000 } };
  const odd = { ...unsigned, signature: sign(k.alg, k.secretKey, signingBytes(unsigned as unknown as Tx)) } as unknown as Tx;
  assert.deepEqual(new Chain(net.genesis).signaturesIn([{ ...blocks[at], txs: [odd] }]), []);
  assert.equal(checkTxStateless(odd), 'invalid signature');
  // Checked with a key that is not the one on the chain: it does not count.
  const c = new Chain(net.genesis);
  for (const b of blocks.slice(0, at)) c.applyBlock(b, net.t + 60_000);
  const forged = copy(blocks[at]).txs[0];
  forged.signature = '00'.repeat(4627);
  c.noteChecked({ tx: forged, publicKeyHex: other.publicKey } as Parameters<Chain['noteChecked']>[0]);
  assert.equal((c as unknown as { processTx(t: unknown, h: number, at: number, apply: boolean): string | null }).processTx(forged, blocks[at].height, blocks[at].timestamp, false), 'invalid signature');
  workers.close();
});

test('threads that fail or do not answer only cost time', async () => {
  const { net, blocks } = busy();
  const slow = new SignatureWorkers(2, 0);
  const f = new Chain(net.genesis);
  await slow.check(f, blocks);
  const closed = new SignatureWorkers(2);
  const going = closed.check(f, blocks);
  closed.close();
  await going;
  assert.equal(await new SignatureWorkers(1).check(f, blocks), 0, 'one core: nothing to gain');
  assert.doesNotThrow(() => f.signaturesIn([{ ...blocks[0], txs: [null, {}, { payload: { type: 'key_add' } }] } as unknown as Block]));
  for (const b of blocks) f.applyBlock(b, net.t + 60_000);
  assert.equal(f.stateRoot(), net.chain.stateRoot());
});

test('packed blocks come out as they went in, at about half the size', () => {
  const { blocks } = busy();
  const t = texts(blocks);
  const data = packBlocks(t);
  assert.deepEqual(unpackBlocks(data).map((b) => JSON.stringify(b)), t.map(String));
  assert.ok(data.length < 0.55 * t.reduce((n, x) => n + x.length, 0));
  assert.deepEqual(unpackBlocks(packBlocks([])), []);
  assert.throws(() => unpackBlocks(data.subarray(0, -3)));
  assert.throws(() => unpackBlocks(data.subarray(0, 10)));
  assert.throws(() => unpackBlocks(Buffer.from('[]')), /not packed/);
});

test('a chain made with OpenSSL is accepted by a node on noble alone', async () => {
  const { net, blocks } = busy();
  const script = `
    import { Chain } from './src/core/chain.ts'; import { mldsaBackendName } from './src/core/crypto.ts'; import './src/core/native-mldsa.ts';
    let s = ''; for await (const c of process.stdin) s += c;
    const { genesis, blocks, now } = JSON.parse(s); const f = new Chain(genesis);
    for (const b of blocks) f.applyBlock(b, now);
    console.log(mldsaBackendName() + ' ' + f.stateRoot());`;
  const p = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { env: { ...process.env, COGITO_CRYPTO: 'noble' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.stdin.end(JSON.stringify({ genesis: net.genesis, blocks, now: net.t + 60_000 }));
  await once(p, 'close');
  assert.equal(out.trim(), `noble (pure JavaScript) ${net.chain.stateRoot()}`);
});
