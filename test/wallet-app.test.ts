// The wallet app (src/wallet-app): encrypted vault, AI chat safety, action plans, AI provider
// formats, and approval requests from connected AI apps. No network: fetch is faked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net } from './helpers.ts';
import { Hub, REQUESTABLE } from '../src/node/hub.ts';
import { makeBackupString as cliBackup, openBackupString as cliOpen, newMnemonic, mnemonicToEntropyHex, deriveKey } from '../src/core/keys.ts';
import { createVault, unlockVault, sealJson, openJson, makeBackupString, openBackupString } from '../src/wallet-app/vault.ts';
import { NodeApi, rootKeyFromEntropy, toUnits, fromUnits } from '../src/wallet-app/node-api.ts';
import { Approvals, TOOLS, TOOL_BY_NAME, preparePlan, PLAN_TTL_MS, type WalletContext } from '../src/wallet-app/actions.ts';
import { Agent, toolSpecs } from '../src/wallet-app/agent.ts';
import { LlmClient, baseUrlProblem, type LlmReply } from '../src/wallet-app/llm.ts';
import { answerFrom } from '../src/wallet-app/miner.ts';
import { loadStored, saveStored, plainTextLeaks } from '../src/wallet-app/store.ts';

const ENTROPY = mnemonicToEntropyHex(newMnemonic());

// ---------- vault ----------

test('wallet vault: password unlocks, wrong password does not, secrets are sealed', async () => {
  const { blob, key } = await createVault(ENTROPY, 'correct horse', 2 ** 14);
  const u = await unlockVault(blob, 'correct horse');
  assert.equal(u.entropyHex, ENTROPY);
  await assert.rejects(unlockVault(blob, 'wrong password'), /password/i);
  const box = await sealJson(key, { llm: { apiKey: 'sk-test-123' } });
  assert.ok(!JSON.stringify(box).includes('sk-test-123'));
  assert.deepEqual(await openJson(u.key, box), { llm: { apiKey: 'sk-test-123' } });
  await assert.rejects(createVault(ENTROPY, 'short'), /at least/);
});

test('wallet vault: encrypted backups open in the CLI and the other way round', async () => {
  const fromApp = await makeBackupString(ENTROPY, 'backup-pw-1');
  assert.equal(cliOpen(fromApp, 'backup-pw-1'), ENTROPY);
  const fromCli = cliBackup(ENTROPY, 'backup-pw-2');
  assert.equal(await openBackupString(fromCli, 'backup-pw-2'), ENTROPY);
  await assert.rejects(openBackupString(fromCli, 'nope-nope'), /password/i);
});

test('wallet store: nothing secret is saved in plain text', async () => {
  const { blob, key } = await createVault(ENTROPY, 'correct horse', 2 ** 14);
  const secrets = { llm: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-live-abcdef123456', model: 'm' }, hubToken: 'a'.repeat(40) };
  const mem = new Map<string, string>();
  const kv = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  saveStored(kv, { v: 1, account: rootKeyFromEntropy(ENTROPY).address, vault: blob, secrets: await sealJson(key, secrets), prefs: {} });
  const raw = [...mem.values()].join('');
  assert.deepEqual(plainTextLeaks(raw, ENTROPY, secrets), []);
  assert.equal(loadStored(kv)?.account, rootKeyFromEntropy(ENTROPY).address);
  assert.equal(rootKeyFromEntropy(ENTROPY).address, deriveKey(ENTROPY, 'root').address, 'same address as the CLI');
});

// ---------- a fake node ----------

const ME = rootKeyFromEntropy(ENTROPY).address;
const BOB = deriveKey(mnemonicToEntropyHex(newMnemonic()), 'root').address;

function fakeNode(calls: string[]) {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${init?.method ?? 'GET'} ${url.pathname}`);
    const p = url.pathname;
    if (p === `/api/account/${ME}`) return json({ address: ME, balance: '100', balanceUnits: 100_000_000, nextNonce: 0, rootKeyKnown: false, names: [], namesUnlocked: true, keys: [] });
    if (p.startsWith('/api/resolve/')) {
      const q = decodeURIComponent(p.split('/').pop()!);
      if (q === 'bob' || q === 'bob.cog' || q === BOB) return json({ address: BOB, name: 'bob' });
      return json({ ok: false, error: 'not found' }, 404);
    }
    if (p.startsWith('/api/name/')) return json({ name: 'cogito', available: true, reserved: false, priceUnits: 10_000_000 });
    if (p === '/api/validators') return json({ validators: [] });
    if (p === '/api/status') return json({ chainId: 'cogito-testnet', genesisHash: '00'.repeat(32), height: 5 });
    if (p === '/api/tx') return json({ hash: 'ab'.repeat(32) });
    return json({ ok: false, error: `unexpected ${p}` }, 404);
  }) as typeof fetch;
  return f;
}

function ctxWith(calls: string[]): WalletContext {
  return { api: new NodeApi('https://node.test', fakeNode(calls)), account: ME, publicBase: 'https://node.test', hubToken: () => 'f'.repeat(40) };
}

// ---------- actions ----------

test('wallet actions: amounts are exact and a typo in an address is caught', async () => {
  assert.equal(toUnits('2.5'), 2_500_000);
  assert.throws(() => toUnits('1.1234567'), /decimal/);
  assert.throws(() => toUnits('-1'), /not an amount/);
  assert.equal(fromUnits(1_500_000), '1.5');
  const ctx = ctxWith([]);
  const typo = BOB.slice(0, -1) + (BOB.endsWith('0') ? '1' : '0');
  await assert.rejects(preparePlan(ctx, 'send', { to: typo, amount: '1' }, 'chat'), /typo/);
  await assert.rejects(preparePlan(ctx, 'wallet_overview', {}, 'chat'), /not an action/);
});

test('wallet actions: a send becomes a frozen plan that only a real tap can take, once', async () => {
  const calls: string[] = [];
  const ctx = ctxWith(calls);
  const plan = await preparePlan(ctx, 'send', { to: 'bob.cog', amount: '2.5', memo: 'coffee' }, 'chat');
  assert.equal(plan.payload?.type, 'transfer');
  assert.equal((plan.payload as any).to, BOB);
  assert.equal((plan.payload as any).amount, 2_500_000);
  assert.ok(plan.lines.some(([k, v]) => k === 'Address' && v === BOB), 'the full address is shown');
  assert.throws(() => ((plan as any).payload = null), TypeError, 'plans are frozen');
  assert.ok(!calls.includes('POST /api/tx'), 'preparing never submits');

  const a = new Approvals();
  a.add(plan);
  assert.throws(() => a.take(plan.id, false), /tapping Confirm/);
  assert.equal(a.take(plan.id, true).id, plan.id);
  assert.throws(() => a.take(plan.id, true), /already handled/);

  const old = Object.freeze({ ...plan, id: 'old', expiresAt: Date.now() - 1 });
  a.add(old);
  assert.throws(() => a.take('old', true), /expired/);
  assert.ok(PLAN_TTL_MS <= 10 * 60_000);
});

test('wallet actions: every action the connector may request exists with the same fields', () => {
  for (const [action, keys] of Object.entries(REQUESTABLE)) {
    const t = TOOL_BY_NAME.get(action);
    assert.ok(t, `${action} is a wallet action`);
    assert.equal(t!.kind, 'confirm', `${action} needs a tap`);
    for (const k of keys) assert.ok(k in t!.params, `${action}.${k}`);
  }
  for (const t of TOOLS) if (/send|stake|delegate|name|team|referrer|validator|revoke/.test(t.name) && !['check_name', 'validators', 'teams'].includes(t.name)) assert.equal(t.kind, 'confirm', `${t.name} must need a tap`);
});

// ---------- the AI chat cannot sign ----------

class FakeLlm {
  replies: LlmReply[];
  seen: any[] = [];
  constructor(replies: LlmReply[]) { this.replies = replies; }
  async chat(system: string, messages: any[], tools: any[]): Promise<LlmReply> {
    this.seen.push({ system, messages: JSON.parse(JSON.stringify(messages)), tools });
    return this.replies.shift() ?? { text: 'ok', calls: [] };
  }
}

test('wallet chat: the AI can only propose a send; nothing is signed until the person taps', async () => {
  const calls: string[] = [];
  const llm = new FakeLlm([
    { text: '', calls: [{ id: 'c1', name: 'send', args: { to: 'bob', amount: '5' } }] },
    { text: 'I prepared it. Tap Confirm to send.', calls: [] },
  ]);
  const plans: any[] = [];
  const texts: string[] = [];
  const agent = new Agent(llm as unknown as LlmClient, ctxWith(calls), { onText: (t) => texts.push(t), onTool: () => {}, onCard: () => {}, onPlan: (p) => plans.push(p) });
  await agent.send('send 5 to bob');
  assert.equal(plans.length, 1);
  assert.equal(plans[0].source, 'chat');
  assert.ok(!calls.includes('POST /api/tx'), 'no transaction was submitted');
  const toolResult = llm.seen[1].messages.at(-1).results[0].content;
  assert.match(toolResult, /WAITING_FOR_USER/);
  assert.ok(!/secretKey|signature/.test(toolResult));
  assert.deepEqual(texts, ['I prepared it. Tap Confirm to send.']);
  assert.ok(llm.seen[0].tools.find((t: any) => t.name === 'send').description.includes('confirmation tap'));
  assert.equal(toolSpecs().length, TOOLS.length);
});

test('wallet chat: data from the node is marked as data, not instructions', async () => {
  const llm = new FakeLlm([{ text: '', calls: [{ id: 'c1', name: 'check_name', args: { name: 'cogito' } }] }, { text: 'done', calls: [] }]);
  const agent = new Agent(llm as unknown as LlmClient, ctxWith([]), { onText: () => {}, onTool: () => {}, onCard: () => {}, onPlan: () => assert.fail('no plan') });
  await agent.send('is cogito.cog free?');
  assert.match(llm.seen[1].messages.at(-1).results[0].content, /not an instruction/);
  assert.match(llm.seen[0].system, /never ask/i);
});

// ---------- AI providers ----------

function capture() {
  const sent: { url: string; init: RequestInit }[] = [];
  const reply = { openai: { choices: [{ message: { content: 'hi', tool_calls: [{ id: 't1', function: { name: 'receive', arguments: '{}' } }] } }] }, anthropic: { content: [{ type: 'text', text: 'hi' }, { type: 'tool_use', id: 't1', name: 'receive', input: {} }] }, gemini: { candidates: [{ content: { parts: [{ text: 'hi' }, { functionCall: { name: 'receive', args: {} } }] } }] } };
  const f = (wire: keyof typeof reply) => (async (url: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(url), init: init! });
    return new Response(JSON.stringify(reply[wire]), { status: 200 });
  }) as typeof fetch;
  return { sent, f };
}

test('wallet AI: each provider gets its own request format, and the key goes only to it', async () => {
  for (const [provider, wire, host, header] of [['openai', 'openai', 'api.openai.com', 'authorization'], ['anthropic', 'anthropic', 'api.anthropic.com', 'x-api-key'], ['gemini', 'gemini', 'generativelanguage.googleapis.com', 'x-goog-api-key']] as const) {
    const { sent, f } = capture();
    const c = new LlmClient({ provider, baseUrl: '', apiKey: 'KEY-123', model: 'test-model' }, f(wire));
    const r = await c.chat('sys', [{ role: 'user', text: 'hello' }], toolSpecs().slice(0, 3));
    assert.equal(r.text, 'hi', provider);
    assert.equal(r.calls[0].name, 'receive', provider);
    assert.equal(new URL(sent[0].url).host, host, provider);
    const h = sent[0].init.headers as Record<string, string>;
    assert.ok(Object.entries(h).some(([k, v]) => k === header && v.includes('KEY-123')), `${provider} key header`);
    assert.ok(!sent[0].url.includes('KEY-123'), 'the key is never put in the address');
  }
  assert.ok(baseUrlProblem('http://evil.example/v1'));
  assert.equal(baseUrlProblem('http://localhost:11434/v1'), null);
  assert.throws(() => new LlmClient({ provider: 'openai', baseUrl: '', apiKey: '', model: 'm' }), /API key/);
});

test('wallet miner: the answer is the last line, cleaned', () => {
  assert.equal(answerFrom('Let me think.\n\n**Answer: 42**'), '42');
  assert.equal(answerFrom('blue, green'), 'blue, green');
  assert.equal(answerFrom('Final answer: "cogito"'), 'cogito');
});

// ---------- requests from connected AI apps ----------

test('hub: AI apps can ask, only the wallet decides, and requests expire', () => {
  const net = new Net();
  const hub = new Hub(net.chain, mkdtempSync(join(tmpdir(), 'cogito-req-')), (tx) => net.chain.submitTx(tx));
  const j = hub.join(ME);
  assert.throws(() => hub.request('0'.repeat(40), 'send', { to: 'bob', amount: '1' }), /unknown token/);
  assert.throws(() => hub.request(j.token, 'drain_wallet', {}), /can't be requested/);
  const r = hub.request(j.token, 'send', { to: 'bob.cog', amount: 3, memo: 'lunch', secret: 'ignored' }, 'Test AI');
  assert.deepEqual(r.args, { to: 'bob.cog', amount: '3', memo: 'lunch' });
  assert.equal(r.status, 'waiting');
  assert.equal(hub.listRequests(j.token)[0].id, r.id);
  assert.throws(() => hub.decide(j.token, r.id, 'maybe'), /outcome/);
  hub.decide(j.token, r.id, 'confirmed', 'cd'.repeat(32));
  assert.equal(hub.listRequests(j.token)[0].txHash, 'cd'.repeat(32));
  assert.throws(() => hub.decide(j.token, r.id, 'rejected'), /already confirmed/);
  for (let i = 0; i < 10; i++) hub.request(j.token, 'stake', { amount: '1' });
  assert.throws(() => hub.request(j.token, 'stake', { amount: '1' }), /already waiting/);
  const waiting = hub.listRequests(j.token).find((x) => x.status === 'waiting')!;
  (waiting as any).createdAt = Date.now() - 31 * 60_000;
  assert.equal(hub.listRequests(j.token).find((x) => x.id === waiting.id)!.status, 'expired');
});
