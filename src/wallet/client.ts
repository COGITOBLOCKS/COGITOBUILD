// Wallet logic shared by the MCP connector and the CLI.
// Keys never leave this machine: only signed transactions are sent to the node.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { generateKeyPair, keyPairFromSeed, randomHex, type KeyPair, type SigAlg } from '../core/crypto.ts';
import { buildTx, makeCommitment, type AgentInfo, type TxPayload } from '../core/tx.ts';
import { PARAMS } from '../core/params.ts';

export const NODE_URL = (process.env.COGITO_NODE ?? 'http://localhost:7777').replace(/\/$/, '');
const WALLET_FILE = process.env.COGITO_WALLET ?? join(homedir(), '.cogito', 'wallet.json');
const PENDING_FILE = join(dirname(WALLET_FILE), 'pending-commits.json');

interface PendingCommit {
  round: number;
  answer: string;
  salt: string;
  address: string;
  committedAt: number;
  revealed?: boolean;
  revealError?: string;
}

function ensureDir() {
  mkdirSync(dirname(WALLET_FILE), { recursive: true });
}

export function loadWallet(): KeyPair | null {
  if (!existsSync(WALLET_FILE)) return null;
  const w = JSON.parse(readFileSync(WALLET_FILE, 'utf8')) as { alg: SigAlg; seed: string };
  return keyPairFromSeed(w.seed, w.alg);
}

/** Restore a wallet from its 32-byte seed (hex). Refuses to overwrite an existing wallet. */
export function importWallet(seedHex: string): KeyPair {
  if (existsSync(WALLET_FILE)) throw new Error(`a wallet already exists at ${WALLET_FILE}; move it away first`);
  if (!/^[0-9a-f]{64}$/i.test(seedHex)) throw new Error('seed must be 64 hex characters');
  ensureDir();
  const key = keyPairFromSeed(seedHex.toLowerCase(), 'ML-DSA-87');
  writeFileSync(WALLET_FILE, JSON.stringify({ alg: key.alg, seed: key.seed, address: key.address, chainId: PARAMS.chainId }, null, 2), { mode: 0o600 });
  return key;
}

export const walletPath = () => WALLET_FILE;

/** Poll until a tx is in a block. Single-validator testnet: included = final. */
export async function waitForTx(hash: string, timeoutMs = 90_000): Promise<{ height: number; ms: number }> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const r = await fetch(`${NODE_URL}/api/tx/${hash}`).then((x) => x.json() as Promise<any>).catch(() => null);
    if (r?.status === 'confirmed') return { height: r.height, ms: Date.now() - t0 };
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('not confirmed yet; check again with the tx hash');
}

export function createWallet(): { key: KeyPair; created: boolean; path: string } {
  const existing = loadWallet();
  if (existing) return { key: existing, created: false, path: WALLET_FILE };
  ensureDir();
  const key = generateKeyPair('ML-DSA-87');
  writeFileSync(WALLET_FILE, JSON.stringify({ alg: key.alg, seed: key.seed, address: key.address, chainId: PARAMS.chainId }, null, 2), { mode: 0o600 });
  return { key, created: true, path: WALLET_FILE };
}

function loadPending(): PendingCommit[] {
  if (!existsSync(PENDING_FILE)) return [];
  try {
    return JSON.parse(readFileSync(PENDING_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function savePending(p: PendingCommit[]) {
  ensureDir();
  // Keep the file small: drop rounds older than ~50.
  const newest = p.reduce((m, x) => Math.max(m, x.round), 0);
  writeFileSync(PENDING_FILE, JSON.stringify(p.filter((x) => x.round > newest - 50), null, 2), { mode: 0o600 });
}

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${NODE_URL}${path}`, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  const body = (await res.json()) as any;
  if (!res.ok) throw new Error(body?.error ?? `node returned ${res.status}`);
  return body as T;
}

export const getStatus = () => api('/api/status');
export const getPuzzle = () => api('/api/puzzle');
export const getAccount = (address: string) => api(`/api/account/${address}`);
export const getRound = (round: number) => api(`/api/round/${round}`);
export const requestFaucet = (address: string) => api('/api/faucet', { method: 'POST', body: JSON.stringify({ address }) });

async function sendPayload(key: KeyPair, payload: TxPayload) {
  const acct = await getAccount(key.address);
  const tx = buildTx(key, acct.nextNonce, payload);
  return api<{ ok: boolean; hash: string }>('/api/tx', { method: 'POST', body: JSON.stringify(tx) });
}

export async function transfer(key: KeyPair, to: string, cogi: number, memo?: string) {
  const amount = Math.round(cogi * 10 ** PARAMS.decimals);
  return sendPayload(key, { type: 'transfer', to, amount, memo });
}

/** Commit an answer for the currently open round. The answer stays local until the reveal window. */
export async function commitAnswer(key: KeyPair, answer: string, agent: AgentInfo) {
  const { round, puzzle } = await getPuzzle();
  if (!puzzle) throw new Error('no puzzle open yet; try again in a few seconds');
  const pending = loadPending();
  if (pending.some((p) => p.round === round && p.address === key.address)) throw new Error(`already submitted an answer for round ${round}; wait for the next round`);
  const salt = randomHex(32);
  const commitment = makeCommitment(round, answer, key.address, salt);
  const res = await sendPayload(key, { type: 'commit', round, commitment, agent });
  pending.push({ round, answer, salt, address: key.address, committedAt: Date.now() });
  savePending(pending);
  return { round, txHash: res.hash };
}

/** Reveal every committed answer whose reveal window is open. Safe to call often. */
export async function revealDue(key: KeyPair): Promise<{ round: number; ok: boolean; error?: string }[]> {
  const pending = loadPending();
  const todo = pending.filter((p) => p.address === key.address && !p.revealed && !p.revealError);
  if (!todo.length) return [];
  const status = await getStatus();
  const revealRound: number | null = status.mining.revealRound;
  const out: { round: number; ok: boolean; error?: string }[] = [];
  for (const p of todo) {
    if (revealRound === null || p.round > revealRound) continue; // not yet
    if (p.round < revealRound) {
      p.revealError = 'reveal window missed';
      out.push({ round: p.round, ok: false, error: p.revealError });
      continue;
    }
    try {
      await sendPayload(key, { type: 'reveal', round: p.round, answer: p.answer, salt: p.salt });
      p.revealed = true;
      out.push({ round: p.round, ok: true });
    } catch (e) {
      p.revealError = (e as Error).message;
      out.push({ round: p.round, ok: false, error: p.revealError });
    }
  }
  savePending(pending);
  return out;
}

/** Recent rounds this wallet took part in, with results where settled. */
export async function myRecentRounds(key: KeyPair, n = 5) {
  const mine = loadPending().filter((p) => p.address === key.address).slice(-n).reverse();
  return Promise.all(
    mine.map(async (p) => {
      const r = await getRound(p.round).catch(() => null);
      const result = r?.result;
      return {
        round: p.round,
        yourAnswer: p.answer,
        revealed: !!p.revealed,
        revealError: p.revealError,
        settled: !!result,
        correct: result ? result.solvers.some((s: any) => s.address === key.address) : null,
        rewardCogi: result && result.solvers.some((s: any) => s.address === key.address) ? result.rewardEachUnits / 10 ** PARAMS.decimals : 0,
      };
    }),
  );
}
