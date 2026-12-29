// End to end on the dev-only fast chain: a validator that switches Falcon mining keys on at a height, a miner
// who signs up over HTTP before and after it, and a follower that checks everything.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.COGITO_DEV_FAST = '1';
const { newAccount } = await import('./helpers.ts');
const { buildTxFor } = await import('../src/core/tx.ts');
const { generatePuzzleAtVersion } = await import('../src/core/puzzle.ts');

const PORT = 21_000 + Math.floor(Math.random() * 2_000);
const V = `http://127.0.0.1:${PORT}`;
const F = `http://127.0.0.1:${PORT + 1}`;
const HEIGHT = 12;
const tmp = mkdtempSync(join(tmpdir(), 'cogita-falcon-node-'));
let nodes: ChildProcess[] = [];
let log = '';
function start(port: number, extra: Record<string, string>) {
  const n = spawn(process.execPath, ['--import', 'tsx', 'src/node/server.ts'], { env: { ...process.env, COGITO_DEV_FALCON_HEIGHT: String(HEIGHT), COGITO_PORT: String(port), COGITO_HOST: '127.0.0.1', COGITO_DATA: join(tmp, String(port)), ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  n.stdout!.on('data', (d) => (log += d));
  n.stderr!.on('data', (d) => (log += d));
  nodes.push(n);
}
after(() => nodes.forEach((n) => n.kill()));

const api = async (base: string, path: string, body?: unknown): Promise<any> => (await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined)).json();
async function until<T>(what: string, fn: () => Promise<T>, ms = 40_000): Promise<NonNullable<T>> {
  for (const t0 = Date.now(); ; await new Promise((r) => setTimeout(r, 150))) {
    const v = await fn().catch(() => undefined);
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out: ${what}\n${log.slice(-2_000)}`);
  }
}

test('falcon mining keys over HTTP: before the height, after it, and on a follower', async () => {
  start(PORT, {});
  const { genesisHash } = await until('validator', async () => { const s = await api(V, '/api/status'); return s.height >= 1 && s; });
  start(PORT + 1, { COGITO_PEER: V });
  const { root } = newAccount();
  assert.ok((await api(V, '/api/faucet', { address: root.address })).ok);
  await until('faucet', async () => (await api(V, `/api/account/${root.address}`)).balanceUnits > 0);
  const early = await api(V, '/api/hub/join', { account: root.address });
  assert.equal(early.mining.alg, 'ML-DSA-87');
  assert.equal((await api(V, '/api/status')).falcon.phase, 'scheduled');

  await until('the height', async () => (await api(V, '/api/status')).falcon.phase === 'active');
  const j = await until('a Falcon key', async () => { const r = await api(V, '/api/hub/join', { account: root.address }); return r.mining.alg === 'FALCON-1024' && r; });
  const { nextNonce } = await api(V, `/api/account/${root.address}`);
  const add = await api(V, '/api/tx', buildTxFor(root.address, root, nextNonce, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + 86_400_000 }, genesisHash));
  assert.ok(add.ok, JSON.stringify(add));
  await until('mining on', async () => (await api(V, `/api/hub/me?token=${j.token}`)).miningEnabled);
  await until('an accepted answer', async () => {
    const { mining: m } = await api(V, '/api/status');
    const answer = generatePuzzleAtVersion(m.puzzle.seed, m.puzzle.version).plainAnswer;
    return (await api(V, '/api/hub/answer', { token: j.token, answer, round: m.commitRound })).ok;
  });
  const solved = await until('a solve', async () => (await api(V, `/api/account/${root.address}`)).mining?.solves);
  assert.equal(solved, 1);

  const { height } = await api(V, '/api/status');
  await until('the follower', async () => (await api(F, '/api/status')).height >= height);
  const [a, b] = await Promise.all([V, F].map((n) => api(n, `/api/block/${height}`)));
  assert.equal(a.hash, b.hash);
  assert.equal((await api(F, `/api/account/${root.address}`)).keys[0].alg, 'FALCON-1024');
  const said = async (n: string) => (await api(n, '/api/status')).falcon;
  assert.match((await said(F)).notice.headline, /started at block 12/);

  // Going back: both nodes restart with an end height. The pages change their words by themselves at the block.
  await Promise.all(nodes.map((n) => new Promise((r) => { n.once('exit', r); n.kill(); })));
  nodes = [];
  const until_ = height + 14;
  start(PORT, { COGITO_DEV_FALCON_UNTIL: String(until_) });
  await until('the validator again', async () => (await said(V)).phase);
  start(PORT + 1, { COGITO_PEER: V, COGITO_DEV_FALCON_UNTIL: String(until_) });
  assert.equal((await said(V)).phase, 'returning');
  assert.equal((await api(V, '/api/hub/join', { account: root.address })).mining.alg, 'ML-DSA-87');
  assert.ok((await api(V, `/api/hub/me?token=${j.token}`)).miningEnabled);
  await until('the end height', async () => (await said(V)).phase === 'returned');
  assert.match((await said(V)).notice.headline, /back on ML-DSA-87/);
  const me = await api(V, `/api/hub/me?token=${j.token}`);
  assert.ok(!me.miningEnabled && /expired/.test(me.problem));
  await until('the follower past it', async () => (await said(F)).phase === 'returned');
});
