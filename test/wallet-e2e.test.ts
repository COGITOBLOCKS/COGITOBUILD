// End-to-end: the wallet app's code against the real HTTP node on the dev-only fast chain.
// A connected AI app asks for a payment through the hosted connector, the wallet turns it into a
// confirmation card, and only the (simulated) tap signs and sends it.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { newMnemonic, mnemonicToEntropyHex } from '../src/core/keys.ts';
import { NodeApi, rootKeyFromEntropy } from '../src/wallet-app/node-api.ts';
import { Approvals, preparePlan, type WalletContext } from '../src/wallet-app/actions.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PORT = 19_200 + Math.floor(Math.random() * 600);
const NODE = `http://127.0.0.1:${PORT}`;
const tmp = mkdtempSync(join(tmpdir(), 'cogito-wallet-e2e-'));
let node: ChildProcess;
let log = '';

async function until<T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 30_000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}\n${log.slice(-1500)}`);
    await sleep(250);
  }
}

before(async () => {
  node = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src/node/server.ts')], {
    env: { ...process.env, COGITO_DEV_FAST: '1', COGITO_DATA: join(tmp, 'data'), COGITO_PORT: String(PORT), COGITO_HOST: '127.0.0.1', COGITO_TX_RATE_BURST: '200', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  node.stdout!.on('data', (d) => (log += d));
  node.stderr!.on('data', (d) => (log += d));
  await until('the node', async () => (await (await fetch(`${NODE}/api/status`)).json()).height >= 1);
});

after(() => {
  node?.kill();
  rmSync(tmp, { recursive: true, force: true });
});

test('wallet app: the page is served', async () => {
  for (const p of ['/wallet', '/wallet.js', '/wallet.css']) {
    const r = await fetch(`${NODE}${p}`);
    assert.equal(r.status, 200, p);
  }
  assert.match(await (await fetch(`${NODE}/wallet`)).text(), /Confirm/);
});

test('wallet app: an AI app asks through the connector, the person confirms in the wallet', async () => {
  const api = new NodeApi(NODE);
  const alice = rootKeyFromEntropy(mnemonicToEntropyHex(newMnemonic()));
  const bob = rootKeyFromEntropy(mnemonicToEntropyHex(newMnemonic()));
  await api.post('/api/faucet', { address: alice.address });
  await until('faucet coins', async () => (await api.get(`/api/account/${alice.address}`)).balanceUnits > 0);

  const j = await api.post('/api/hub/join', { account: alice.address });
  await api.sendTx(alice, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + 30 * 86_400_000, label: 'Hosted mining (any AI)' });
  await until('mining switched on', async () => (await api.get(`/api/hub/me?token=${j.token}`)).miningEnabled);

  // The AI app (any MCP client) files a request. It gets no key and can't sign anything.
  const mcp = new Client({ name: 'test-ai-app', version: '1.0.0' });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(`${NODE}/mcp/hub/${j.token}`)));
  const tools = (await mcp.listTools()).tools.map((t) => t.name);
  assert.ok(tools.includes('cogito_request_send') && tools.includes('cogito_payment_link'));
  const res: any = await mcp.callTool({ name: 'cogito_request_send', arguments: { to: bob.address, amount: '1.5', memo: 'thanks' } });
  assert.ok(!res.isError, JSON.stringify(res));
  const link: any = await mcp.callTool({ name: 'cogito_payment_link', arguments: { amount: '2' } });
  assert.match(link.content[0].text, /\/pay\?to=cog87_/);

  // The wallet picks it up and shows a card.
  const { requests } = await api.get(`/api/hub/requests?token=${j.token}`);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].status, 'waiting');
  const ctx: WalletContext = { api, account: alice.address, publicBase: NODE, hubToken: () => j.token };
  const plan = await preparePlan(ctx, requests[0].action, requests[0].args, 'connector');
  assert.equal((plan.payload as any).to, bob.address);
  const before = (await api.get(`/api/account/${bob.address}`)).balanceUnits;
  await sleep(1500);
  assert.equal((await api.get(`/api/account/${bob.address}`)).balanceUnits, before, 'nothing moves without the tap');

  // The tap.
  const approvals = new Approvals();
  approvals.add(plan);
  const taken = approvals.take(plan.id, true);
  const { hash } = await api.sendTx(alice, taken.payload!);
  await api.post('/api/hub/requests/decide', { token: j.token, id: requests[0].id, outcome: 'confirmed', txHash: hash });
  assert.ok(await api.waitTx(hash, 30_000), 'confirmed on chain');
  assert.equal((await api.get(`/api/account/${bob.address}`)).balanceUnits, before + 1_500_000);

  const st: any = await mcp.callTool({ name: 'cogito_approval_status', arguments: {} });
  assert.match(st.content[0].text, /confirmed/);
  await mcp.close();

  const bad = await fetch(`${NODE}/api/hub/requests/decide`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: j.token, id: requests[0].id, outcome: 'rejected' }) });
  assert.equal(bad.status, 400, 'a decision is final');
});
