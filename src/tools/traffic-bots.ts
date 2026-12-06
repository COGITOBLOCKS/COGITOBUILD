#!/usr/bin/env -S npx tsx
// Traffic bots: five agents that keep the testnet busy and measure how much load it can carry.
//
//   Daily traffic   each bot sends BOT_DAILY_TX (default 40) random transfers a day to the other bots,
//                   at random times. No fees on testnet, so coins only move around between them.
//   Stress bursts   BOT_BURSTS (default 3) times a day, at random times at least 3 h apart, every bot
//                   plus its helper accounts submits as many transfers as the node accepts for
//                   BURST_SECONDS (default 60). Each burst writes a report: accepted vs refused, txs per
//                   block, block sizes, confirmation times, peak mempool.
//
// Runs on the node's own machine: it reads the faucet key from the node's data folder to fund the
// bots, and the operator token so the per-IP limit doesn't throttle it (validation and the mempool cap
// still apply). Never point it at somebody else's node.
//
//   COGITO_DATA=<node data folder> npx tsx src/tools/traffic-bots.ts            run forever
//   ... traffic-bots.ts --burst-now                                             one burst, then exit
//
// Files in <data>/bots/: keys.json (throwaway bot keys), state.json (today's plan), traffic.log,
// bursts.jsonl (one JSON report per burst).

import '../core/native-mldsa.ts'; // hardened OpenSSL signing when available (must load first)
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { keyPairFromSeed, generateKeyPair, sha3Hex, type KeyPair } from '../core/crypto.ts';
import { buildTx, txHash, type Tx } from '../core/tx.ts';
import { PARAMS } from '../core/params.ts';
import { loadNodeKeys } from '../node/keystore.ts';

const NODE = (process.env.COGITO_NODE ?? 'http://127.0.0.1:7777').replace(/\/$/, '');
const DATA = process.env.COGITO_DATA ?? join(process.cwd(), 'data');
const DIR = join(DATA, 'bots');
const num = (k: string, d: number) => (process.env[k] !== undefined && Number.isFinite(Number(process.env[k])) ? Number(process.env[k]) : d);
const BOTS = num('BOTS', 5);
const DAILY_TX = num('BOT_DAILY_TX', 40);
const BURSTS = num('BOT_BURSTS', 3);
const BURST_SECONDS = num('BURST_SECONDS', 60);
const HELPERS = num('BURST_HELPERS', 20);
const UNIT = 10 ** PARAMS.decimals;
const DAY = 86_400_000;

mkdirSync(DIR, { recursive: true });
const logFile = join(DIR, 'traffic.log');
function log(msg: string) {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  appendFileSync(logFile, line + '\n');
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

// ---------- node API ----------

const adminFile = join(DATA, 'admin-token');
const ADMIN = existsSync(adminFile) ? readFileSync(adminFile, 'utf8').trim() : '';

async function api(path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const r = await fetch(`${NODE}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', ...(ADMIN ? { 'x-cogito-admin': ADMIN } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const account = async (a: string) => (await api(`/api/account/${a}`)).body as { balanceUnits: number; nonce: number; nextNonce: number; rootKeyKnown: boolean };

// ---------- keys ----------

interface Bot { name: string; key: KeyPair; helpers: KeyPair[] }

function loadBots(): Bot[] {
  const f = join(DIR, 'keys.json');
  let seeds: string[] = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).seeds : [];
  while (seeds.length < BOTS) seeds.push(generateKeyPair().seed);
  writeFileSync(f, JSON.stringify({ note: 'Throwaway testnet traffic-bot keys. Not secret-critical.', seeds }, null, 2), { mode: 0o600 });
  return seeds.slice(0, BOTS).map((seed, i) => ({
    name: `bot-${i + 1}`,
    key: keyPairFromSeed(seed),
    // Helpers are derived from the bot's seed, so they are the same accounts every burst.
    helpers: Array.from({ length: HELPERS }, (_, h) => keyPairFromSeed(sha3Hex(`COGITO_BOT_HELPER|${seed}|${h}`))),
  }));
}

let faucetCache: KeyPair | null = null;
function faucetKey(): KeyPair {
  if (faucetCache) return faucetCache;
  const keys = loadNodeKeys(DATA, undefined, (m) => log(m));
  if (!keys) throw new Error(`no node keys in ${DATA}: run the bots on the validator's machine, with COGITO_DATA set to its data folder`);
  return (faucetCache = keyPairFromSeed(keys.faucet.seed, keys.faucet.alg));
}

let GENESIS = '';
const known = new Set<string>(); // accounts whose public key the chain already has

async function send(from: KeyPair, to: string, units: number, memo: string, nonce?: number): Promise<{ ok: boolean; status: number; error?: string; hash?: string }> {
  let n = nonce;
  let keyKnown = known.has(from.address);
  if (n === undefined) {
    const a = await account(from.address);
    n = a.nextNonce;
    keyKnown = a.rootKeyKnown;
  }
  const tx = buildTx(from, n, { type: 'transfer', to, amount: units, memo }, GENESIS, { keyKnown });
  const r = await api('/api/tx', tx);
  return { ok: r.status === 200 && r.body.ok, status: r.status, error: r.body.error, hash: txHash(tx) };
}

async function waitBlocks(n: number) {
  const start = (await api('/api/status')).body.height;
  while ((await api('/api/status')).body.height < start + n) await sleep(1000);
}

// ---------- funding ----------

/** Top bots up from the faucet, and helpers from their bot, so bursts never run dry. */
async function fund(bots: Bot[], withHelpers: boolean) {
  const faucet = faucetKey();
  for (const b of bots) {
    const a = await account(b.key.address);
    if (a.rootKeyKnown) known.add(b.key.address);
    if (a.balanceUnits < 2_000 * UNIT) {
      for (let i = 0; i < 3; i++) {
        const r = await send(faucet, b.key.address, 10_000 * UNIT, `top-up ${b.name}`);
        if (r.ok) { log(`funded ${b.name} with 10,000 COGITA`); break; }
        await sleep(1500);
      }
    }
  }
  if (!withHelpers) return;
  await waitBlocks(1);
  const need = new Map<Bot, KeyPair[]>();
  for (const b of bots) {
    const list: KeyPair[] = [];
    for (const h of b.helpers) {
      const a = await account(h.address);
      if (a.rootKeyKnown) known.add(h.address);
      if (a.balanceUnits < 10 * UNIT) list.push(h);
    }
    need.set(b, list);
  }
  // A bot may have at most 8 pending transactions, so helpers are funded in waves of 8. All bots
  // send their wave together, then wait one block: 20 helpers take 3 blocks, whatever the bot count.
  const waves = Math.ceil(Math.max(0, ...[...need.values()].map((l) => l.length)) / PARAMS.maxPendingPerAccount);
  for (let w = 0; w < waves; w++) {
    for (const b of bots) {
      const wave = need.get(b)!.slice(w * PARAMS.maxPendingPerAccount, (w + 1) * PARAMS.maxPendingPerAccount);
      if (!wave.length) continue;
      const a = await account(b.key.address);
      let nonce = a.nextNonce;
      if (a.rootKeyKnown) known.add(b.key.address);
      for (const h of wave) await send(b.key, h.address, 100 * UNIT, 'helper funding', nonce++);
    }
    await waitBlocks(1);
  }
  for (const [b, list] of need) if (list.length) log(`${b.name}: funded ${list.length} helpers with 100 COGITA each`);
}

// ---------- daily plan ----------

interface State { day: number; tx: Record<string, number[]>; bursts: number[] }
const stateFile = join(DIR, 'state.json');

function planDay(day: number): State {
  const start = day * DAY, now = Date.now();
  const times = (n: number) => Array.from({ length: n }, () => start + Math.floor(Math.random() * DAY)).filter((t) => t > now).sort((a, b) => a - b);
  // Bursts: random, at least 3 h apart.
  const bursts: number[] = [];
  for (let tries = 0; bursts.length < BURSTS && tries < 1000; tries++) {
    const t = start + Math.floor(Math.random() * DAY);
    if (bursts.every((b) => Math.abs(b - t) > 3 * 3_600_000)) bursts.push(t);
  }
  const s: State = { day, tx: {}, bursts: bursts.filter((t) => t > now).sort((a, b) => a - b) };
  for (let i = 1; i <= BOTS; i++) s.tx[`bot-${i}`] = times(DAILY_TX);
  return s;
}

function loadState(): State {
  const day = Math.floor(Date.now() / DAY);
  if (existsSync(stateFile)) {
    const s = JSON.parse(readFileSync(stateFile, 'utf8')) as State;
    if (s.day === day) return s;
  }
  const s = planDay(day);
  writeFileSync(stateFile, JSON.stringify(s));
  log(`planned day: ${DAILY_TX} transfers per bot; bursts at ${s.bursts.map((t) => new Date(t).toISOString().slice(11, 16)).join(', ') || 'none left today'} UTC`);
  return s;
}

// ---------- stress burst ----------

async function burst(bots: Bot[]) {
  log(`BURST starting: ${bots.length} bots + ${bots.length * HELPERS} helpers for ${BURST_SECONDS}s`);
  await fund(bots, true);
  const accounts = bots.flatMap((b) => [b.key, ...b.helpers]);
  const addrs = accounts.map((k) => k.address);
  const nonce = new Map<string, number>();
  const confirmed = new Map<string, number>();
  for (const k of accounts) {
    const a = await account(k.address);
    nonce.set(k.address, a.nextNonce);
    confirmed.set(k.address, a.nonce ?? a.nextNonce);
    if (a.rootKeyKnown) known.add(k.address);
  }
  const startHeight = (await api('/api/status')).body.height as number;
  const sentAt = new Map<string, number>();
  const confirmMs: number[] = [];
  const refused: Record<string, number> = {};
  let submitted = 0, accepted = 0, peakMempool = 0, seenHeight = startHeight;
  const blocks: { height: number; txs: number; ours: number; bytes: number; intervalMs: number }[] = [];
  let lastTs = 0;

  const t0 = Date.now();
  const end = t0 + BURST_SECONDS * 1000;

  async function watchBlocks() {
    const r = await api(`/api/blocks/from/${seenHeight + 1}?limit=50`);
    for (const b of r.body as any[]) {
      let ours = 0;
      for (const tx of b.txs as Tx[]) {
        const h = txHash(tx);
        const at = sentAt.get(h);
        if (at !== undefined) { ours++; confirmMs.push(b.timestamp - at); sentAt.delete(h); confirmed.set(tx.from, (confirmed.get(tx.from) ?? 0) + 1); known.add(tx.from); }
      }
      blocks.push({ height: b.height, txs: b.txs.length, ours, bytes: JSON.stringify(b).length, intervalMs: lastTs ? b.timestamp - lastTs : 0 });
      lastTs = b.timestamp;
      seenHeight = b.height;
    }
    const st = (await api('/api/status')).body;
    peakMempool = Math.max(peakMempool, st.mempool ?? 0);
  }

  while (Date.now() < end) {
    // Every account keeps up to 8 transactions in flight (the per-account mempool limit).
    const jobs: Promise<void>[] = [];
    for (const k of accounts) {
      const inFlight = nonce.get(k.address)! - confirmed.get(k.address)!;
      for (let i = inFlight; i < PARAMS.maxPendingPerAccount && Date.now() < end; i++) {
        const n = nonce.get(k.address)!;
        nonce.set(k.address, n + 1);
        const to = pick(addrs.filter((a) => a !== k.address));
        const tx = buildTx(k, n, { type: 'transfer', to, amount: rnd(1, 10) * 1000, memo: 'stress' }, GENESIS, { keyKnown: known.has(k.address) });
        const h = txHash(tx);
        submitted++;
        jobs.push(api('/api/tx', tx).then((r) => {
          if (r.status === 200 && r.body.ok) { accepted++; sentAt.set(h, Date.now()); }
          else {
            const why = r.status === 503 ? 'mempool full' : String(r.body.error ?? r.status).replace(/\d+/g, 'N');
            refused[why] = (refused[why] ?? 0) + 1;
            nonce.set(k.address, Math.min(nonce.get(k.address)!, n)); // resync: retry this nonce
          }
        }).catch((e) => { refused[`network: ${(e as Error).message}`] = (refused[`network: ${(e as Error).message}`] ?? 0) + 1; nonce.set(k.address, Math.min(nonce.get(k.address)!, n)); }));
        if (jobs.length >= 32) { await Promise.all(jobs.splice(0)); }
      }
    }
    await Promise.all(jobs);
    await watchBlocks();
    await sleep(500);
  }
  // Let the mempool drain (up to 6 more blocks).
  for (let i = 0; i < 6 && sentAt.size; i++) { await waitBlocks(1); await watchBlocks(); }

  confirmMs.sort((a, b) => a - b);
  const q = (p: number) => (confirmMs.length ? Math.round(confirmMs[Math.min(confirmMs.length - 1, Math.floor(p * confirmMs.length))] / 100) / 10 : null);
  const secs = (Date.now() - t0) / 1000;
  const report = {
    at: new Date(t0).toISOString(), node: NODE, chainId: PARAMS.chainId, seconds: Math.round(secs), accounts: accounts.length,
    submitted, accepted, included: confirmMs.length, stillPending: sentAt.size, refused,
    acceptedPerSec: Math.round((accepted / BURST_SECONDS) * 10) / 10,
    includedPerSec: Math.round((confirmMs.length / secs) * 10) / 10,
    maxTxsPerBlock: Math.max(0, ...blocks.map((b) => b.txs)), blockCap: PARAMS.maxTxPerBlock,
    maxBlockKB: Math.round(Math.max(0, ...blocks.map((b) => b.bytes)) / 1024),
    confirmSec: { p50: q(0.5), p95: q(0.95), max: q(1) }, peakMempool, blocks,
  };
  appendFileSync(join(DIR, 'bursts.jsonl'), JSON.stringify(report) + '\n');
  log(`BURST done: ${accepted}/${submitted} accepted, ${report.included} included, ${report.includedPerSec} tx/s, max ${report.maxTxsPerBlock} txs (${report.maxBlockKB} KB) in a block, confirm p50 ${report.confirmSec.p50}s p95 ${report.confirmSec.p95}s, peak mempool ${peakMempool}, refused ${JSON.stringify(refused)}`);
  return report;
}

// ---------- main ----------

async function main() {
  for (;;) {
    try { GENESIS = (await api('/api/status')).body.genesisHash; if (GENESIS) break; } catch { /* node not up yet */ }
    log(`waiting for the node at ${NODE}…`);
    await sleep(5000);
  }
  if (!ADMIN) log('warning: no admin-token in the data folder; the per-IP limit will throttle bursts');
  const bots = loadBots();
  log(`bots: ${bots.map((b) => `${b.name}=${b.key.address.slice(0, 14)}…`).join(' ')}`);
  await fund(bots, false);

  if (process.argv.includes('--burst-now')) { await burst(bots); return; }

  let state = loadState();
  for (;;) {
    const day = Math.floor(Date.now() / DAY);
    if (state.day !== day) state = loadState();
    const now = Date.now();
    if (state.bursts.length && state.bursts[0] <= now) {
      state.bursts.shift();
      writeFileSync(stateFile, JSON.stringify(state));
      try { await burst(bots); } catch (e) { log(`burst failed: ${(e as Error).message}`); }
      continue;
    }
    for (const b of bots) {
      const due = state.tx[b.name];
      while (due?.length && due[0] <= Date.now()) {
        due.shift();
        const to = pick(bots.filter((x) => x !== b));
        const units = rnd(10, 500) * (UNIT / 100); // 0.10 – 5.00 COGITA
        try {
          const r = await send(b.key, to.key.address, units, 'traffic bot');
          if (r.ok) known.add(b.key.address);
          log(`${b.name} → ${to.name}: ${units / UNIT} COGITA ${r.ok ? 'sent' : `refused (${r.error})`}`);
        } catch (e) { log(`${b.name}: send failed (${(e as Error).message})`); }
        writeFileSync(stateFile, JSON.stringify(state));
      }
    }
    if (Math.random() < 0.01) await fund(bots, false).catch(() => {});
    await sleep(5000);
  }
}

main().catch((e) => { log(`fatal: ${(e as Error).message}`); process.exit(1); });
