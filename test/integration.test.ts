// End-to-end test of the real HTTP node, wallet CLI and MCP wallet on the dev-only fast chain.
//
// Boots `src/node/server.ts` with COGITO_DEV_FAST=1 (chainId cogito-devnet, 1 s blocks) in a temp
// data dir, then drives the wallet exactly as a user and an AI would:
//   faucet → transfer A→B → a full mining round through the MCP connector.
// Testnet parameters are never touched: the devnet has its own chainId.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { generatePuzzleAtVersion } from '../src/core/puzzle.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PORT = 17_000 + Math.floor(Math.random() * 2_000);
const NODE = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'integration-test-pw';

const tmp = mkdtempSync(join(tmpdir(), 'cogito-it-'));
const baseEnv = { ...process.env, COGITO_DEV_FAST: '1', COGITO_NODE: NODE, COGITO_PASSWORD: PASSWORD, NO_COLOR: '1' };
let node: ChildProcess;
let nodeLog = '';

async function api(path: string, init?: RequestInit): Promise<any> {
  const r = await fetch(`${NODE}${path}`, { ...init, headers: { 'content-type': 'application/json' } });
  return { status: r.status, headers: r.headers, body: await r.json() };
}

async function until<T>(what: string, fn: () => Promise<T | undefined | null | false>, timeoutMs = 20_000, everyMs = 200): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = await fn().catch(() => undefined);
    if (v) return v;
    if (Date.now() - t0 > timeoutMs) throw new Error(`timed out waiting for ${what}\n--- node log ---\n${nodeLog.slice(-2000)}`);
    await sleep(everyMs);
  }
}

/** Run the wallet CLI for one user (each user has their own COGITO_HOME). */
async function wallet(home: string, ...args: string[]): Promise<string> {
  const { stdout } = await run(process.execPath, [join(ROOT, 'bin/cogito.mjs'), ...args], { env: { ...baseEnv, COGITO_HOME: home }, timeout: 60_000 });
  return stdout;
}

const homeA = join(tmp, 'alice');
const homeB = join(tmp, 'bob');
let addrA = '';
let addrB = '';

before(async () => {
  node = spawn(process.execPath, ['--import', 'tsx', join(ROOT, 'src/node/server.ts')], {
    env: { ...baseEnv, COGITO_DATA: join(tmp, 'data'), COGITO_PORT: String(PORT), COGITO_HOST: '127.0.0.1', COGITO_TX_RATE_BURST: '200' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  node.stdout!.on('data', (d) => (nodeLog += d));
  node.stderr!.on('data', (d) => (nodeLog += d));
  await until('node to produce block 1', async () => (await api('/api/status')).body.height >= 1);
});

after(() => {
  node?.kill();
  rmSync(tmp, { recursive: true, force: true });
});

test('devnet: node reports the dev chain, never the testnet', async () => {
  const { body } = await api('/api/status');
  assert.equal(body.chainId, 'cogito-devnet');
  assert.equal(body.blockTimeMs, 1000);
  assert.equal(body.mode, 'validator');
});

test('wallets: create two accounts (mining key auto-authorised)', async () => {
  const outA = await wallet(homeA, 'create');
  const outB = await wallet(homeB, 'create');
  addrA = outA.match(/cog87_[0-9a-f]{64}_[0-9a-z]{4}/)![0];
  addrB = outB.match(/cog87_[0-9a-f]{64}_[0-9a-z]{4}/)![0];
  assert.notEqual(addrA, addrB);
  assert.match(outA, /AI mining enabled/);
});

test('faucet: A receives 25 COGITA', async () => {
  const out = await wallet(homeA, 'faucet');
  assert.match(out, /Confirmed in block \d+/);
  const { body } = await api(`/api/account/${addrA}`);
  assert.equal(body.balanceUnits, 25_000_000);
});

test('faucet: cooldown and bad addresses are refused with clear errors', async () => {
  const again = await api('/api/faucet', { method: 'POST', body: JSON.stringify({ address: addrA }) });
  assert.equal(again.status, 429);
  assert.match(again.body.error, /cooldown/);
  const typo = addrB.slice(0, -1) + (addrB.endsWith('a') ? 'b' : 'a');
  const bad = await api('/api/faucet', { method: 'POST', body: JSON.stringify({ address: typo }) });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /checksum/);
});

test('transfer: A sends 7.5 COGITA to B and both balances update', async () => {
  const out = await wallet(homeA, 'send', addrB, '7.5', 'integration');
  assert.match(out, /Confirmed in block \d+/);
  const a = (await api(`/api/account/${addrA}`)).body;
  const b = (await api(`/api/account/${addrB}`)).body;
  assert.equal(a.balanceUnits, 17_500_000);
  assert.equal(b.balanceUnits, 7_500_000);
  const txs = (await api(`/api/account/${addrB}/txs`)).body;
  assert.ok(txs.some((t: any) => t.type === 'transfer' && t.payload.to === addrB && t.payload.amount === 7_500_000 && t.direction === 'in'));
});

test('history: CLI lines, direction and paging on /api/account/:addr/txs', async () => {
  const outA = await wallet(homeA, 'history');
  assert.match(outA, /Sent 7\.5 COGITA to cog87_/);
  assert.match(outA, /Received 25 COGITA from cog87_/); // the faucet drip
  const outB = await wallet(homeB, 'history');
  assert.match(outB, /Received 7\.5 COGITA from cog87_[0-9a-f]{6}.*\("integration"\)/);
  const all = await api(`/api/account/${addrA}/txs`);
  const total = Number(all.headers.get('x-total-count'));
  assert.ok(total >= 2 && all.body.length === total);
  assert.equal(all.body[0].direction, 'out'); // newest first: A's send
  const page2 = (await api(`/api/account/${addrA}/txs?limit=1&offset=1`)).body;
  assert.equal(page2.length, 1);
  assert.equal(page2[0].hash, all.body[1].hash);
  const junk = await api(`/api/account/${addrA}/txs?limit=abc&offset=-5`);
  assert.equal(junk.status, 200);
  assert.equal(junk.body.length, total);
});

test('explorer: /api/txs lists the latest confirmed transactions, newest first', async () => {
  const all = (await api('/api/txs?limit=50')).body;
  assert.ok(Array.isArray(all) && all.length >= 2);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].height >= all[i].height, 'newest block first');
  const one = (await api('/api/txs?limit=1')).body;
  assert.equal(one.length, 1);
  assert.equal(one[0].hash, all[0].hash);
  assert.equal((await api(`/api/tx/${one[0].hash}`)).body.hash, one[0].hash);
  const junk = await api('/api/txs?limit=abc');
  assert.equal(junk.status, 200);
  assert.ok(junk.body.length <= 20);
});

test('explorer: block by height and by hash, and /scan serves the explorer', async () => {
  const byHeight = (await api('/api/block/1')).body;
  const byHash = await api(`/api/block/${byHeight.hash}`);
  assert.equal(byHash.status, 200);
  assert.equal(byHash.body.height, 1);
  assert.equal((await api(`/api/block/${'f'.repeat(64)}`)).status, 404);
  const html = await (await fetch(`${NODE}/scan`)).text();
  assert.match(html, /id="searchForm"/);
  assert.match(html, /#\/tx\//);
});

test('transfer: a garbage transaction is rejected, not crashing the node', async () => {
  const r = await api('/api/tx', { method: 'POST', body: JSON.stringify({ hello: 'world' }) });
  assert.equal(r.status, 400);
  assert.equal(r.body.ok, false);
  assert.equal((await api('/api/status')).status, 200);
});

test('mining: a full Proof of Thought round through the MCP wallet', { timeout: 60_000 }, async () => {
  const mcp = new Client({ name: 'integration-test', version: '1.0.0' });
  await mcp.connect(new StdioClientTransport({ command: process.execPath, args: [join(ROOT, 'bin/cogito-mcp.mjs')], env: { ...baseEnv, COGITO_HOME: homeA } as Record<string, string> }));
  try {
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r: any = await mcp.callTool({ name, arguments: args });
      const text = r.content[0].text as string;
      if (r.isError) throw new Error(text);
      return text.startsWith('{') ? JSON.parse(text) : text;
    };
    const tools = (await mcp.listTools()).tools.map((t) => t.name);
    for (const t of ['cogito_wallet', 'cogito_get_puzzle', 'cogito_submit_answer', 'cogito_mining_status']) assert.ok(tools.includes(t), `missing tool ${t}`);
    const w = await call('cogito_wallet');
    assert.equal(w.account, addrA);
    assert.match(w.aiMining, /enabled/);

    // Start at the top of a commit window so the answer lands with a full window to spare.
    await until('start of a commit window', async () => (await api('/api/status')).body.mining.blocksLeftToCommit === 2, 10_000, 50);
    const p = await call('cogito_get_puzzle');
    // The test plays the AI: it derives the answer from the puzzle seed (block hash at round × 2).
    const seed = (await api(`/api/block/${p.round * 2}`)).body.hash;
    const version = (await api(`/api/round/${p.round}`)).body.puzzle.version;
    assert.equal(version, 2, 'devnet uses puzzle generator v2 from round 0');
    const pz = generatePuzzleAtVersion(seed, version);
    assert.equal(pz.prompt, p.puzzle);
    const sub = await call('cogito_submit_answer', { answer: pz.plainAnswer, model: 'integration-test' });
    assert.equal(sub.round, p.round);

    // The connector reveals on its own; poll results (as an AI would) until the round settles.
    const settled = await until('round to settle', async () => {
      const s = await call('cogito_mining_status');
      const r = s.recentRounds.find((x: any) => x.round === p.round);
      return r?.settled ? r : undefined;
    }, 30_000, 300);
    assert.equal(settled.correct, true);
    assert.equal(settled.rewardCogi, 100);
    assert.ok(settled.points >= 10);

    const acct = (await api(`/api/account/${addrA}`)).body;
    assert.equal(acct.balanceUnits, 117_500_000);
    assert.equal(acct.mining.solves, 1);
    const h = await call('cogito_history', { limit: 50 });
    assert.ok(h.transactions.some((t: any) => t.what === `Answered the puzzle for round ${p.round} (sealed)`));
    assert.ok(h.transactions.some((t: any) => t.what === `Revealed the answer for round ${p.round}`));
    const board = (await api('/api/leaderboard')).body;
    assert.ok(JSON.stringify(board).includes(addrA));
  } finally {
    await mcp.close();
  }
});

test('website, scan and points pages are served, and the points API checks out', async () => {
  for (const [path, marker] of [['/classic', 'by thinking'], ['/scan', 'Cogita Scan'], ['/points', 'Season 1 points']]) {
    const r = await fetch(`${NODE}${path}`);
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get('content-type') ?? '', /text\/html/);
    const html = await r.text();
    assert.ok(html.includes(marker), `${path} should contain "${marker}"`);
    assert.ok(html.includes('brand.js') && html.includes('links.js') && html.includes('cg-header'), `${path} uses the shared header`);
  }
  for (const asset of ['/brand.js', '/links.js', '/brand.css', '/logo-160.png', '/wordmark.png', '/favicon.png']) assert.equal((await fetch(`${NODE}${asset}`)).status, 200, asset);
  assert.equal((await fetch(`${NODE}/scan/`, { redirect: 'manual' })).status, 301);

  // A has mined one round (previous test): the report and its ledger agree.
  const p = (await api(`/api/points/${addrA}`)).body;
  assert.equal(p.address, addrA);
  assert.ok(p.totals.points >= 10);
  assert.equal(p.check.ok, true);
  assert.equal(p.ledger.entries.filter((e: any) => e.kind === 'mining').reduce((s: number, e: any) => s + e.points, 0), p.totals.miningPoints);
  assert.deepEqual(p.downline.map((l: any) => l.layer), [1, 2, 3]);
  const missing = await api('/api/points/nobody-here');
  assert.equal(missing.status, 404);
  assert.match(missing.body.error, /nobody-here\.cog/);
});

test('home page: the new website when website/dist is built, else the classic page; no path escapes', async () => {
  const { existsSync } = await import('node:fs');
  const built = existsSync(join(ROOT, 'website', 'dist', 'index.html'));
  const home = await fetch(`${NODE}/`);
  assert.equal(home.status, 200);
  const html = await home.text();
  if (built) {
    assert.ok(html.includes('id="root"') && html.includes('by Thinking'), '/ serves the new website');
    assert.equal((await fetch(`${NODE}/brand/logo.png`)).status, 200);
    assert.equal((await fetch(`${NODE}/robots.txt`)).status, 200);
  } else {
    assert.ok(html.includes('id="cg-header"'), '/ falls back to the classic home page');
  }
  for (const bad of ['/assets/..%2fpackage.json', '/brand/..%2f..%2fpackage.json', '/assets/missing.js']) {
    assert.equal((await fetch(`${NODE}${bad}`)).status, 404, bad);
  }
});

test('every page has the shared top navigation; /privacy matches docs/PRIVACY.md', async () => {
  const { readFileSync } = await import('node:fs');
  for (const path of ['/classic', '/mine', '/scan', '/points', '/privacy', '/roadmap', '/validators', '/u', '/pay', '/teams']) {
    const html = await (await fetch(`${NODE}${path}`)).text();
    assert.ok(html.includes('id="cg-header"') && html.includes('brand.js') && html.includes('links.js'), `${path} has the shared header`);
    assert.ok(html.includes('id="cg-footer"'), `${path} has the shared footer`);
  }
  // The header comes from brand.js: four groups (Mine, Wallet, Explore, Learn) that between them hold every route.
  const brand = await (await fetch(`${NODE}/brand.js`)).text();
  for (const group of ["['Mine'", "['Wallet'", "['Explore'", "['Learn'"]) assert.ok(brand.includes(group), `nav has the group ${group}`);
  for (const route of ["['mine'", "['stake'", "['teams'", "['points'", "['wallet'", "['pay'", "['scan'", "['validators'", "['roadmap'", "['guide'", "['github'"]) assert.ok(brand.includes(route), `nav has the route ${route}`);
  // Every section heading of the policy appears on the page, so the two can't drift apart unnoticed.
  const md = readFileSync(new URL('../docs/PRIVACY.md', import.meta.url), 'utf8');
  const page = await (await fetch(`${NODE}/privacy`)).text();
  for (const h of md.split('\n').filter((l) => /^##? /.test(l)).map((l) => l.replace(/^#+ /, '').replace(/[*`]/g, ''))) {
    assert.ok(page.replace(/<[^>]+>/g, '').includes(h.replace(/&/g, '&amp;')) || page.replace(/<[^>]+>/g, '').includes(h), `privacy page is missing "${h}"`);
  }
  assert.equal((await fetch(`${NODE}/mine/`, { redirect: 'manual' })).status, 301);
  // Search engines: one address per page, and each page names it.
  const moved = await fetch(`${NODE}/mine.html?ref=x`, { redirect: 'manual' });
  assert.deepEqual([moved.status, moved.headers.get('location')], [301, '/mine?ref=x']);
  for (const p of ['mine', 'wallet', 'scan', 'points', 'validators', 'roadmap', 'teams', 'pay', 'privacy']) {
    const text = await (await fetch(`${NODE}/${p}`)).text();
    assert.ok(text.includes(`<link rel="canonical" href="https://cogitachain.com/${p}" />`), `/${p} names its main address`);
    for (const tag of ['og:title', 'og:description', 'og:image"', 'twitter:card']) assert.ok(text.includes(tag), `/${p} has ${tag}`);
    assert.equal((await fetch(`${NODE}/${p}`, { method: 'HEAD' })).status, 200);
  }
  assert.equal((await fetch(`${NODE}/api/status`, { method: 'HEAD' })).status, 200);
  // The documentation, made from docs/*.md.
  for (const p of ['/docs', '/docs/faq']) {
    const r = await fetch(`${NODE}${p}`);
    const text = await r.text();
    assert.equal(r.status, 200);
    assert.ok(text.includes(`<link rel="canonical" href="https://cogitachain.com${p}" />`) && text.includes('/docs/proof-of-thought'));
    assert.equal((await fetch(`${NODE}${p}/`, { redirect: 'manual' })).headers.get('location'), p);
  }
  const diagram = /\/docs\/diagrams\/\w+\.svg/.exec(await (await fetch(`${NODE}/docs/proof-of-thought`)).text())![0];
  assert.equal((await fetch(NODE + diagram)).headers.get('content-type'), 'image/svg+xml');
  assert.equal((await fetch(`${NODE}/docs/not-a-page`)).status, 404);
  assert.equal((await fetch(`${NODE}/nothing-here`, { method: 'HEAD' })).status, 404);
  // A mining link acts on GET: a link checker's HEAD must never reach it.
  assert.equal((await fetch(`${NODE}/m/${'0'.repeat(40)}`, { method: 'HEAD' })).status, 404);
  // v0.6 endpoints and the one-click validator installers.
  const vals = await (await fetch(`${NODE}/api/validators`)).json();
  assert.equal(vals.rules.bondCogi, 50_000);
  assert.ok(Array.isArray(vals.validators));
  assert.ok(Array.isArray(await (await fetch(`${NODE}/api/teams`)).json()));
  assert.equal((await fetch(`${NODE}/api/profile/nobody-here`)).status, 404);
  for (const f of ['cogita-validator-windows.cmd', 'cogita-validator.sh']) {
    const r = await fetch(`${NODE}/downloads/${f}`);
    assert.equal(r.status, 200, f);
    assert.match(r.headers.get('content-disposition') ?? '', /attachment/);
    assert.match(await r.text(), /scripts\/validator\/setup|COGITO_PEER/);
  }
  assert.equal((await fetch(`${NODE}/qr.js`)).status, 200);
  // The roadmap page shows every item of docs/ROADMAP.md with the same status (done or in progress).
  const road = readFileSync(new URL('../docs/ROADMAP.md', import.meta.url), 'utf8');
  const roadPage = (await (await fetch(`${NODE}/roadmap`)).text()).replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
  const items = road.split('\n').filter((l) => /^- (✅|🚧) /u.test(l));
  assert.ok(items.length > 10, 'roadmap has items');
  for (const l of items) {
    const done = l.includes('✅');
    const text = l.replace(/^- (✅|🚧) /u, '');
    assert.ok(roadPage.includes(`<li class="${done ? 'done' : 'wip'}">`) && roadPage.includes(`<span>${text}</span><em>${done ? 'Done' : 'In progress'}</em>`), `roadmap page shows "${text}"`);
  }
});

test('every answer carries browser protections, and API reads are limited per client', async () => {
  for (const path of ['/wallet', '/scan', '/', '/nope']) {
    const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { headers: { accept: 'text/html' } });
    assert.match(r.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/, path);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(r.headers.get('strict-transport-security'));
  }
  const get = (path: string, ip: string) => fetch(`http://127.0.0.1:${PORT}${path}`, { headers: { 'cf-connecting-ip': ip } });
  const burst = await Promise.all(Array.from({ length: 330 }, () => get('/api/status', '203.0.113.7').then(async (r) => (await r.arrayBuffer(), r.status))));
  assert.ok(burst.filter((s) => s === 200).length >= 300);
  assert.ok(burst.includes(429));
  const refused = await get('/api/status', '203.0.113.7');
  await refused.arrayBuffer();
  const other = await get('/api/status', '203.0.113.8');
  assert.equal(other.status, 200, 'other people are not affected');
  await other.arrayBuffer();
});
