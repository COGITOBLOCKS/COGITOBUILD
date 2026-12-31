// End to end on the dev-only fast chain: answers become batched at a height, and a follower keeps up.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.COGITO_DEV_FAST = '1';
const { newAccount } = await import('./helpers.ts');
const { convertChain } = await import('../src/node/compact.ts');
const { buildTxFor } = await import('../src/core/tx.ts');
const { generatePuzzleAtVersion } = await import('../src/core/puzzle.ts');

const PORT = 25_000 + Math.floor(Math.random() * 2_000);
const V = `http://127.0.0.1:${PORT}`;
const F = `http://127.0.0.1:${PORT + 1}`;
const HEIGHT = 12;
const tmp = mkdtempSync(join(tmpdir(), 'cogita-batch-node-'));
const nodes: ChildProcess[] = [];
let log = '';
function start(port: number, extra: Record<string, string> = {}) {
  const n = spawn(process.execPath, ['--import', 'tsx', 'src/node/server.ts'], { env: { ...process.env, COGITO_DEV_UPGRADE_HEIGHT: '4', COGITO_DEV_BATCH_HEIGHT: String(HEIGHT), COGITO_PRUNE_ANSWERS: '1', COGITO_PORT: String(port), COGITO_HOST: '127.0.0.1', COGITO_DATA: join(tmp, String(port)), ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  n.stdout!.on('data', (d) => (log += d));
  n.stderr!.on('data', (d) => (log += d));
  nodes.push(n);
  return n;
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

test('batched answers over HTTP: the same wallets and hub, a restart in the slim form, a follower, and working links', async () => {
  let node = start(PORT);
  const { genesisHash, batching } = await until('validator', async () => { const s = await api(V, '/api/status'); return s.height >= 1 && s; });
  assert.deepEqual(batching, { fromHeight: HEIGHT, active: false, maxAnswersPerBlock: 1000, keepSignaturesDays: 7 });
  // The form the public node uses.
  node.kill();
  await new Promise((r) => node.once('exit', r));
  convertChain(join(tmp, String(PORT)), 'slim');
  node = start(PORT);
  await until('restart', async () => (await api(V, '/api/status')).height >= 1);
  const { root } = newAccount();
  assert.ok((await api(V, '/api/faucet', { address: root.address })).ok);
  await until('faucet', async () => (await api(V, `/api/account/${root.address}`)).balanceUnits > 0);
  const j = await api(V, '/api/hub/join', { account: root.address });
  const { nextNonce } = await api(V, `/api/account/${root.address}`);
  assert.ok((await api(V, '/api/tx', buildTxFor(root.address, root, nextNonce, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + 86_400_000 }, genesisHash))).ok);
  await until('mining on', async () => (await api(V, `/api/hub/me?token=${j.token}`)).miningEnabled);
  await until('batching', async () => (await api(V, '/api/status')).batching.active);
  const answer = () => until('an accepted answer', async () => {
    const { mining: m } = await api(V, '/api/status');
    return (await api(V, '/api/hub/answer', { token: j.token, answer: generatePuzzleAtVersion(m.puzzle.seed, m.puzzle.version).plainAnswer, round: m.commitRound })).ok;
  });
  await answer();
  await until('a solve', async () => (await api(V, `/api/account/${root.address}`)).mining?.solves >= 1);
  assert.ok(readdirSync(join(tmp, String(PORT), 'signatures', 'answers')).length >= 1);

  // The explorer's list of the latest transactions names hashes that can be opened.
  const list = await api(V, '/api/txs?limit=20');
  assert.ok(list.some((t: any) => t.type === 'reveal'));
  for (const t of list) assert.equal((await api(V, `/api/tx/${t.hash}`)).status, 'confirmed');
  const reveal = list.find((t: any) => t.type === 'reveal');
  const block = await api(V, `/api/block/${reveal.height}`);
  assert.ok(block.answerCount >= 1 && block.answerSignaturesDeleted === false);

  start(PORT + 1, { COGITO_PEER: V });
  await until('follower', async () => {
    const [a, b] = [await api(F, '/api/status'), await api(V, '/api/status')];
    return a.height > reveal.height && b.height - a.height < 4;
  });
  assert.equal((await api(F, `/api/block/${reveal.height}`)).hash, block.hash);
  assert.doesNotMatch(log, /sync error|failed|could not/);
});
