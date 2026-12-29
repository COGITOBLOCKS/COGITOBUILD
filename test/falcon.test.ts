// Falcon-1024 mining keys: smaller signatures for puzzle answers, from a set height, and for nothing else.
import { test, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chain, type Block } from '../src/core/chain.ts';
import { addressFromPublicKey, falconKeyPair, generateKeyPair, isAddress, isKeyAddress, keyPairFromSeed, sign, verify, type KeyPair } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { buildTxFor, type TxPayload } from '../src/core/tx.ts';
import { FalconKeys } from '../src/node/falcon-keys.ts';
import { Hub } from '../src/node/hub.ts';
import { openBlockFile } from '../src/node/open-chain.ts';
import { convertChain } from '../src/node/compact.ts';
import { DAY, Net, newAccount } from './helpers.ts';

const falcon = PARAMS.falcon as { fromHeight: number; untilHeight: number };
const off = falcon.fromHeight;
afterEach(() => { falcon.fromHeight = falcon.untilHeight = off; });

const F = generateKeyPair('FALCON-1024');
const keyAdd = (k: KeyPair, role: 'mining' | 'device' = 'mining'): TxPayload => ({ type: 'key_add', role, alg: k.alg, publicKey: k.publicKey });
const error = (r: { ok: boolean; error?: string }) => (assert.equal(r.ok, false), r.error!);
const replay = (net: Net) => { const f = new Chain(net.genesis); for (const b of net.chain.blocks) f.applyBlock(structuredClone(b), Date.now() + DAY); return f; };

function mined() {
  falcon.fromHeight = 0;
  const net = new Net();
  const { root } = newAccount();
  net.fund(root.address);
  net.block();
  assert.ok(net.submit(root.address, root, keyAdd(F)).ok);
  net.block();
  const send = (payload: TxPayload) => net.chain.submitTx(buildTxFor(root.address, F, net.chain.getAccount(root.address).pendingNonce, payload, net.chain.genesisHash, { keyKnown: true }));
  return { net, root, send };
}

test('it is off on the testnet, and off means refused, in the mempool and in a block', () => {
  assert.ok(off > 1e15);
  const net = new Net();
  const { root } = newAccount();
  net.fund(root.address);
  net.block();
  assert.match(error(net.submit(root.address, root, keyAdd(F))), /not switched on/);
  // A validator that includes one anyway makes a block nobody accepts.
  falcon.fromHeight = 0;
  assert.ok(net.submit(root.address, root, keyAdd(F)).ok);
  net.block();
  falcon.fromHeight = 2;
  assert.throws(() => replay(net), /not switched on/);
  falcon.fromHeight = 1;
  assert.equal(replay(net).tipHash, net.chain.tipHash);
});

test('a Falcon key mines, and a follower and a stored chain agree', () => {
  const { net, root } = mined();
  const other = newAccount().root;
  // A registered key is named, not repeated: a Falcon transaction that brings its public key is refused.
  net.submit = (account, key, payload) => net.chain.submitTx(buildTxFor(account, key, net.chain.getAccount(account).pendingNonce, payload, net.chain.genesisHash, { keyKnown: key === F }));
  net.round([{ account: root.address, key: F }, { account: other.address, key: other }]);
  assert.equal(net.chain.miners.get(root.address)!.solves, 1);
  assert.equal(net.chain.miners.get(other.address)!.solves, 1);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
  const dir = mkdtempSync(join(tmpdir(), 'cogita-falcon-'));
  writeFileSync(join(dir, 'blocks.jsonl'), net.chain.blocks.map((b) => JSON.stringify(b) + '\n').join(''));
  convertChain(dir, 'slim');
  const store = openBlockFile(dir);
  for (const _ of store.load());
  for (const b of net.chain.blocks) {
    assert.equal(store.text(b.height)!.toString(), JSON.stringify(b));
    assert.equal(store.header(b.height)!.bytes, JSON.stringify(b).length);
  }
  store.close();
});

test('a Falcon key can only answer puzzles', () => {
  const { net, root, send } = mined();
  const { root: friend } = newAccount();
  assert.match(error(send({ type: 'transfer', to: friend.address, amount: 1 })), /mining key cannot sign transfer/);
  assert.match(error(send({ type: 'stake', amount: 1_000_000 })), /mining key cannot sign stake/);
  assert.match(error(net.submit(root.address, root, keyAdd(generateKeyPair('FALCON-1024'), 'device'))), /only be a mining key/);
  // Not an account: it cannot sign for itself and nothing can be sent to it.
  assert.match(error(net.submit(F.address, F, { type: 'transfer', to: friend.address, amount: 1 })), /only sign as a registered mining key|bad from/);
  assert.ok(!isAddress(F.address) && isKeyAddress(F.address));
  assert.match(error(net.submit(root.address, root, { type: 'transfer', to: F.address, amount: 1 })), /bad recipient/);
  // The owner can take it away.
  assert.ok(net.submit(root.address, root, { type: 'key_remove', key: F.address }).ok);
  net.block();
  assert.match(error(send({ type: 'heartbeat', height: 1, hash: net.chain.blocks[0].hash })), /not authorised/);
});

test('nobody can change a signature and have it still count', () => {
  const msg = new TextEncoder().encode('COGITO_TX_V2|x');
  const sig = sign(F.alg, F.secretKey, msg);
  assert.equal(sig.length, 2560);
  assert.ok(verify(F.alg, F.publicKey, msg, sig));
  const bytes = Buffer.from(sig, 'hex');
  let accepted = 0;
  // Every 13th bit, and all of the last 60 bytes (padding). All 10,240 were tried once: none is accepted.
  for (let bit = 0; bit < bytes.length * 8; bit += bit < (bytes.length - 60) * 8 ? 13 : 1) {
    bytes[bit >> 3] ^= 1 << (bit & 7);
    if (verify(F.alg, F.publicKey, msg, bytes.toString('hex'))) accepted++;
    bytes[bit >> 3] ^= 1 << (bit & 7);
  }
  assert.equal(accepted, 0);
  assert.ok(!verify(F.alg, F.publicKey, msg, sig + '00') && !verify(F.alg, F.publicKey, msg, sig.slice(0, -2)));
  assert.ok(!verify('ML-DSA-87', F.publicKey, msg, sig) && !verify(F.alg, generateKeyPair().publicKey, msg, sig));
});

test('a key is restored from its saved halves, never from a seed', () => {
  assert.throws(() => keyPairFromSeed('00'.repeat(32), 'FALCON-1024'), /cannot be restored/);
  const again = falconKeyPair(F.publicKey, F.secretKey);
  assert.equal(again.address, F.address);
  assert.notEqual(addressFromPublicKey(F.publicKey, 'ML-DSA-87').slice(6, 70), F.address.slice(6, 70));
});

const pool = new FalconKeys(2);
after(() => pool.close());

test('hub: ML-DSA-87 until the height or while no key is ready, then Falcon, which survives a restart', async () => {
  const net = new Net();
  const dir = mkdtempSync(join(tmpdir(), 'cogita-falcon-hub-'));
  let give = true;
  const make = () => new Hub(net.chain, dir, (tx) => net.chain.submitTx(tx), () => (give ? pool.take() : null));
  let hub = make();
  const { root } = newAccount();
  net.fund(root.address);
  net.block();
  assert.equal(hub.join(root.address).mining.alg, 'ML-DSA-87');
  while (pool.count < 2) await new Promise((r) => setTimeout(r, 50));
  falcon.fromHeight = 0;
  give = false;
  assert.equal(hub.join(root.address).mining.alg, 'ML-DSA-87');
  give = true;
  const t = performance.now();
  const j = hub.join(root.address);
  assert.ok(performance.now() - t < 100, 'signing up does not wait for a key to be made');
  assert.equal(j.mining.alg, 'FALCON-1024');
  assert.ok(net.submit(root.address, root, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + DAY }).ok);
  net.block();
  assert.ok(hub.readiness(j.token).ready);
  net.toRoundStart();
  hub = make(); // restart
  const { commitRound } = net.chain.miningStatus();
  hub.answer(j.token, generatePuzzleWithAnswer(net.chain.puzzleSeed(commitRound)!, commitRound).plainAnswer);
  for (let i = 0; i < 4; i++) { net.block(); hub.tick(); }
  net.block();
  assert.equal(net.chain.miners.get(root.address)!.solves, 1);
  assert.ok(net.chain.blocks.flatMap((b: Block) => b.txs).filter((x) => x.alg === 'FALCON-1024').length === 2);
  assert.ok(readFileSync(join(dir, 'hub.json'), 'utf8').length < 3_000, 'the big keys are not in the file written for every answer');
  // If the key file is lost the miner is told to sign up again; nothing breaks.
  rmSync(join(dir, 'hub-falcon.json'));
  const lost = make().readiness(j.token);
  assert.ok(!lost.ready && /no longer on this server/.test(lost.reason));
  assert.equal(replay(net).tipHash, net.chain.tipHash);
});

test('going back: no Falcon after the height, mining goes on with ML-DSA-87, nothing is lost', async () => {
  falcon.fromHeight = 0;
  const net = new Net();
  const dir = mkdtempSync(join(tmpdir(), 'cogita-falcon-back-'));
  while (!pool.count) await new Promise((r) => setTimeout(r, 50));
  const hub = new Hub(net.chain, dir, (tx) => net.chain.submitTx(tx), () => pool.take());
  const { root } = newAccount();
  const step = () => { net.block(); hub.tick(); };
  const mine = (token: string) => {
    net.toRoundStart();
    const { commitRound: r } = net.chain.miningStatus();
    hub.answer(token, generatePuzzleWithAnswer(net.chain.puzzleSeed(r)!, r).plainAnswer);
    for (let i = 0; i < 5; i++) step();
  };
  const authorise = (j: ReturnType<Hub['join']>) => {
    assert.ok(net.submit(root.address, root, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + 30 * DAY }).ok);
    step();
  };
  net.fund(root.address);
  step();
  const old = hub.join(root.address);
  assert.equal(old.mining.alg, 'FALCON-1024');
  authorise(old);
  mine(old.token);
  assert.equal(net.chain.miners.get(root.address)!.solves, 1);
  const balance = net.chain.getAccount(root.address).balance;

  // Announced: nobody gets a new Falcon key, and the old one ends at the block, so the pages renew it in time.
  falcon.untilHeight = net.chain.height + 6;
  const soon = hub.readiness(old.token);
  assert.ok(soon.ready && soon.expiresAt! < Date.now() + DAY);
  const renewed = hub.join(root.address);
  assert.equal(renewed.mining.alg, 'ML-DSA-87');
  mine(old.token); // it still works until then
  assert.equal(net.chain.miners.get(root.address)!.solves, 2);
  while (net.chain.height < falcon.untilHeight) step();

  // Over: refused as a key, as a signature, and in a block; the page is told "expired", which makes it renew.
  const late = hub.readiness(old.token);
  assert.ok(!late.ready && /expired/.test(late.reason));
  assert.match(error(net.submit(root.address, root, keyAdd(F))), /switched off again/);
  const until = falcon.untilHeight;
  falcon.untilHeight = off;
  mine(old.token);
  falcon.untilHeight = until;
  assert.throws(() => replay(net), /switched off again/);
});

test('after going back, an ML-DSA-87 key carries on with the same account, and followers agree', () => {
  const { net, root } = mined();
  const plain = newAccount().mining;
  net.submit = (account, key, payload) => net.chain.submitTx(buildTxFor(account, key, net.chain.getAccount(account).pendingNonce, payload, net.chain.genesisHash, { keyKnown: key === F }));
  net.round([{ account: root.address, key: F }]);
  falcon.untilHeight = net.chain.height;
  assert.ok(net.submit(root.address, root, { type: 'key_remove', key: F.address }).ok); // the old key can still be removed
  assert.ok(net.submit(root.address, root, keyAdd(plain)).ok);
  net.block();
  net.round([{ account: root.address, key: plain }]);
  assert.equal(net.chain.miners.get(root.address)!.solves, 2);
  assert.equal(replay(net).stateRoot(), net.chain.stateRoot());
});
