// Wallet logic shared by the CLI and the MCP connector.
//
// Files in ~/.cogito (override with COGITO_HOME):
//   keystore.json     the 24-word secret, encrypted with your password (scrypt + AES-256-GCM)
//   mining-key.json   a mining-only key: can submit puzzle answers for your account, nothing else
//   pending-*.json    commit secrets and requests waiting for your approval
//
// The AI connector only ever uses the mining key. Sending coins or changing settings needs
// the root key, which only you unlock, in the CLI, with your password.

import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { keyPairFromSeed, randomHex, type KeyPair, type SigAlg } from '../core/crypto.ts';
import { buildTxFor, makeCommitment, normalizeName, type AgentInfo, type TxPayload } from '../core/tx.ts';
import { PARAMS } from '../core/params.ts';
import { decryptSecret, deriveKey, encryptSecret, entropyToWords, isBackupString, makeBackupString, mnemonicToEntropyHex, newMnemonic, openBackupString, type EncryptedBlob } from '../core/keys.ts';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

/** The public testnet (https://cogitachain.com) unless COGITO_NODE says otherwise; the dev chain defaults to a local node. */
export const PUBLIC_NODE = 'https://cogitachain.com';
export const NODE_URL = (process.env.COGITO_NODE ?? (process.env.COGITO_DEV_FAST === '1' ? 'http://localhost:7777' : PUBLIC_NODE)).replace(/\/$/, '');
const HOME = process.env.COGITO_HOME ?? (process.env.COGITO_WALLET ? join(process.env.COGITO_WALLET, '..') : join(homedir(), '.cogito'));
const F = {
  keystore: join(HOME, 'keystore.json'),
  legacy: join(HOME, 'wallet.json'),
  mining: join(HOME, 'mining-key.json'),
  commits: join(HOME, 'pending-commits.json'),
  approvals: join(HOME, 'pending-approvals.json'),
};
export const walletHome = () => HOME;

const MINING_KEY_DAYS = 30;

function ensureDir() {
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
}

function writeSecret(path: string, data: unknown) {
  ensureDir();
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, path);
}

function readJson<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** How the user runs a wallet command: `npx cogito-wallet …` when installed from npm (that name always resolves
 *  to this package; plain `npx cogito` could fetch an unrelated package), `npm run wallet -- …` in the code folder. */
export function walletCmd(args: string): string {
  return import.meta.url.includes('/node_modules/') ? `npx cogito-wallet ${args}` : `npm run wallet -- ${args}`;
}

// ---------- node API (every call times out: nothing can hang) ----------

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${NODE_URL}${path}`, { ...init, signal: AbortSignal.timeout(15_000), headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  } catch (e) {
    const err = e as Error;
    throw new Error(err.name === 'TimeoutError' ? `node at ${NODE_URL} did not respond within 15s` : `cannot reach node at ${NODE_URL} (${err.message})`);
  }
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(body?.error ?? `node returned ${res.status}`);
  return body as T;
}

export const getStatus = () => api('/api/status');
/** Length of a mining round on the network right now, in seconds. */
export const roundSeconds = (status: { blockTimeMs: number; roundBlocks: number }): number => (status.blockTimeMs * status.roundBlocks) / 1000;
export const getPuzzle = () => api('/api/puzzle');
export const getAccount = (address: string) => api(`/api/account/${address}`);
export const getAccountTxs = (address: string, limit = 50, offset = 0) => api<any[]>(`/api/account/${address}/txs?limit=${limit}&offset=${offset}`);

const short = (a: string) => `${a.slice(0, 12)}…${a.slice(-4)}`;
const cogi = (units: number) => `${(units / 10 ** PARAMS.decimals).toLocaleString('en-US', { maximumFractionDigits: PARAMS.decimals })} ${PARAMS.ticker}`;

/** One plain-English line for a transaction, from `me`'s point of view. Shared by the CLI and the AI connector. */
export function describeTx(t: { from: string; payload: TxPayload }, me: string): string {
  const p = t.payload as any;
  const out = t.from === me;
  switch (p.type) {
    case 'transfer': return out ? `Sent ${cogi(p.amount)} to ${short(p.to)}${p.memo ? ` ("${p.memo}")` : ''}` : `Received ${cogi(p.amount)} from ${short(t.from)}${p.memo ? ` ("${p.memo}")` : ''}`;
    case 'set_referrer': return out ? `Set referrer to ${short(p.referrer)}` : `New referral: ${short(t.from)} joined with your link`;
    case 'key_add': return `Authorised a ${p.role} key${p.expiresAt ? ` (expires ${new Date(p.expiresAt).toISOString().slice(0, 10)})` : ''}`;
    case 'key_remove': return 'Removed a key';
    case 'name_claim': return `Claimed ${p.name}.cog`;
    case 'name_release': return `Released ${p.name}.cog`;
    case 'name_transfer': return out ? `Gave ${p.name}.cog to ${short(p.to)}` : `Received ${p.name}.cog from ${short(t.from)}`;
    case 'commit': return `Answered the puzzle for round ${p.round} (sealed)`;
    case 'reveal': return `Revealed the answer for round ${p.round}${p.next ? ` and answered round ${p.round + 1} (sealed)` : ''}`;
    case 'stake': return p.validator ? (out ? `Delegated ${cogi(p.amount)} to validator ${short(p.validator)}` : `New delegation: ${cogi(p.amount)} from ${short(t.from)}`) : `Staked ${cogi(p.amount)}`;
    case 'unstake': return `Unstaked ${cogi(p.amount)}${p.validator ? ` from validator ${short(p.validator)}` : ''} (unlocks in ${PARAMS.unbondingMs / 86_400_000} days)`;
    case 'validator_register': return `Became a testnet validator ("${p.moniker}"), bond ${cogi(PARAMS.validatorBondUnits)}`;
    case 'validator_exit': return `Stopped validating (bond unlocks in ${PARAMS.unbondingMs / 86_400_000} days)`;
    case 'heartbeat': return `Validator node heartbeat (block ${p.height})`;
    case 'team_join': return `Joined team ${p.team}`;
    case 'team_leave': return 'Left team';
    case 'storage_proof': return `Proved it keeps its share of the chain history (block ${p.height})`;
    case 'private_deposit': return `Put ${cogi(PARAMS.privacy.poolUnits[p.pool] ?? 0)} into private pool ${p.pool}`;
    case 'private_withdraw': return out ? `Withdrew from private pool ${p.pool} to ${short(p.to)}` : `Received ${cogi(PARAMS.privacy.poolUnits[p.pool] ?? 0)} from private pool ${p.pool}, less its fee`;
    default: return p.type;
  }
}
export const getRound = (round: number) => api(`/api/round/${round}`);
export const checkName = (name: string) => api(`/api/name/${encodeURIComponent(normalizeName(name))}`);

/** Accepts an address or a name (with or without .cog). Returns the address and its name. */
export async function resolveRecipient(input: string): Promise<{ address: string; name: string | null }> {
  return api(`/api/resolve/${encodeURIComponent(input.trim())}`);
}

export const requestFaucet = (address: string) => api('/api/faucet', { method: 'POST', body: JSON.stringify({ address }) });

/** Poll until a tx is in a block. Single-validator testnet: included = final. */
export async function waitForTx(hash: string, timeoutMs = 90_000): Promise<{ height: number; ms: number }> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const r = await api(`/api/tx/${hash}`).catch(() => null);
    if (r?.status === 'confirmed') return { height: r.height, ms: Date.now() - t0 };
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('not confirmed yet; check later with the tx hash');
}

async function send(account: string, key: KeyPair, payload: TxPayload) {
  // Sign for the chain this node is actually running, so a tx can never be replayed on another chain.
  const [acct, status] = await Promise.all([getAccount(account), getStatus()]);
  if (typeof status?.genesisHash !== 'string') throw new Error('node is too old for this wallet (no genesis hash); update the node');
  // Leave out the 2.6 KB public key when the chain already knows it (root key after the first tx,
  // device and mining keys once registered). Older nodes don't report it, so the key is included.
  const keyKnown = key.address === account ? acct.rootKeyKnown === true : (acct.keys ?? []).some((k: any) => k.address === key.address);
  const tx = buildTxFor(account, key, acct.nextNonce, payload, status.genesisHash, { keyKnown });
  return api<{ ok: boolean; hash: string }>('/api/tx', { method: 'POST', body: JSON.stringify(tx) });
}

// ---------- keystore ----------

interface Keystore {
  version: 2;
  chainId: string;
  account: string;
  createdAt: number;
  secret: EncryptedBlob; // 32-byte entropy behind the 24 words
}

interface MiningKeyFile {
  account: string;
  alg: SigAlg;
  seed: string;
  address: string;
  expiresAt: number;
}

export function hasWallet(): boolean {
  return existsSync(F.keystore) || existsSync(F.legacy);
}

/** The account address, without needing the password. */
export function accountAddress(): string | null {
  if (existsSync(F.keystore)) return readJson<Keystore | null>(F.keystore, null)?.account ?? null;
  const legacy = readJson<{ seed: string; alg: SigAlg } | null>(F.legacy, null);
  return legacy ? keyPairFromSeed(legacy.seed, legacy.alg).address : null;
}

function saveAccount(entropyHex: string, password: string): { account: string } {
  const root = deriveKey(entropyHex, 'root');
  const ks: Keystore = { version: 2, chainId: PARAMS.chainId, account: root.address, createdAt: Date.now(), secret: encryptSecret(hexToBytes(entropyHex), password) };
  writeSecret(F.keystore, ks);
  const mining = deriveKey(entropyHex, 'mining', 0);
  writeSecret(F.mining, { account: root.address, alg: mining.alg, seed: mining.seed, address: mining.address, expiresAt: 0 } satisfies MiningKeyFile);
  return { account: root.address };
}

/** New account. Returns the 24 words: show them to the user once; they are never stored in plain text. */
export function createAccount(password: string): { words: string; account: string } {
  if (hasWallet()) throw new Error(`a wallet already exists in ${HOME}`);
  const words = newMnemonic();
  const { account } = saveAccount(mnemonicToEntropyHex(words), password);
  return { words, account };
}

/** Restore from 24 words or from an encrypted COGITO1- backup string. */
export function importAccount(input: string, password: string, backupPassword?: string): { account: string } {
  if (hasWallet()) throw new Error(`a wallet already exists in ${HOME}; move it away first`);
  const entropy = isBackupString(input) ? openBackupString(input, backupPassword ?? password) : mnemonicToEntropyHex(input);
  return saveAccount(entropy, password);
}

function unlockEntropy(password: string): string {
  const ks = readJson<Keystore | null>(F.keystore, null);
  if (!ks) throw new Error('this wallet has no 24-word recovery phrase (created before v0.2); create a new wallet and send your coins to it');
  return bytesToHex(decryptSecret(ks.secret, password));
}

/** Root key: needed for sending, keys and referrals. */
export function unlockRoot(password: string): { account: string; key: KeyPair } {
  if (!existsSync(F.keystore) && existsSync(F.legacy)) {
    const l = readJson<{ seed: string; alg: SigAlg }>(F.legacy, null as any);
    const key = keyPairFromSeed(l.seed, l.alg);
    return { account: key.address, key };
  }
  const key = deriveKey(unlockEntropy(password), 'root');
  return { account: key.address, key };
}

export function revealWords(password: string): string {
  return entropyToWords(unlockEntropy(password));
}

/** Encrypted copy/paste backup: useless without a Cogita wallet and the password. */
export function backupString(password: string, backupPassword?: string): string {
  return makeBackupString(unlockEntropy(password), backupPassword ?? password);
}

/** Mining-only signer used by the AI connector. Legacy wallets fall back to their single key. */
export function miningSigner(): { account: string; key: KeyPair; expiresAt: number; legacy: boolean } | null {
  const m = readJson<MiningKeyFile | null>(F.mining, null);
  if (m) return { account: m.account, key: keyPairFromSeed(m.seed, m.alg), expiresAt: m.expiresAt, legacy: false };
  const l = readJson<{ seed: string; alg: SigAlg } | null>(F.legacy, null);
  if (l) {
    const key = keyPairFromSeed(l.seed, l.alg);
    return { account: key.address, key, expiresAt: Number.MAX_SAFE_INTEGER, legacy: true };
  }
  return null;
}

/** Register (or renew) the mining key on-chain for `days` days. Signed by the root key. */
export async function authorizeMining(password: string, days = MINING_KEY_DAYS) {
  const { account, key } = unlockRoot(password);
  const m = readJson<MiningKeyFile | null>(F.mining, null);
  if (!m) throw new Error('no mining key on this computer');
  const acct = await getAccount(account);
  const expiresAt = Date.now() + days * 86_400_000;
  if (acct.keys?.some((k: any) => k.address === m.address)) {
    const r = await send(account, key, { type: 'key_remove', key: m.address });
    await waitForTx(r.hash);
  }
  const mk = keyPairFromSeed(m.seed, m.alg);
  const r = await send(account, key, { type: 'key_add', role: 'mining', alg: mk.alg, publicKey: mk.publicKey, expiresAt, label: 'AI mining key' });
  writeSecret(F.mining, { ...m, expiresAt });
  return { hash: r.hash, expiresAt, miningKey: m.address };
}

export async function revokeKey(password: string, keyAddress: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'key_remove', key: keyAddress });
}

export async function setReferrer(password: string, referrer: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'set_referrer', referrer });
}

export async function transfer(password: string, to: string, cogi: number, memo?: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'transfer', to, amount: Math.round(cogi * 10 ** PARAMS.decimals), memo });
}

const units = (cogi: number) => Math.round(cogi * 10 ** PARAMS.decimals);

/** Stake COGITA: personal staking, or a delegation when `validator` is given. */
export async function stake(password: string, cogi: number, validator?: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'stake', amount: units(cogi), validator });
}

export async function unstake(password: string, cogi: number, validator?: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'unstake', amount: units(cogi), validator });
}

export async function registerValidator(password: string, moniker: string, website?: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'validator_register', moniker, website });
}

export async function exitValidator(password: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'validator_exit' });
}

/** Link a validator node: authorise its node key (a mining-role key: heartbeats only, can never move coins). */
export async function linkValidatorNode(password: string, nodePublicKey: string) {
  const { account, key } = unlockRoot(password);
  const pk = nodePublicKey.trim();
  if (!/^[0-9a-f]{100,}$/.test(pk)) throw new Error('that is not a node key: copy the whole text from validator-node-key.txt on your validator node');
  return send(account, key, { type: 'key_add', role: 'mining', alg: 'ML-DSA-87', publicKey: pk, label: 'validator node' });
}

export async function joinTeam(password: string, team: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'team_join', team: normalizeName(team) });
}

export async function leaveTeam(password: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'team_leave' });
}

export const getProfile = (q: string) => api(`/api/profile/${encodeURIComponent(q)}`);
export const getValidators = () => api('/api/validators');

export async function claimName(password: string, name: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'name_claim', name: normalizeName(name) });
}

export async function transferName(password: string, name: string, to: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'name_transfer', name: normalizeName(name), to });
}

export async function releaseName(password: string, name: string) {
  const { account, key } = unlockRoot(password);
  return send(account, key, { type: 'name_release', name: normalizeName(name) });
}

// ---------- approvals (the AI asks, the human approves) ----------

export interface Approval {
  id: string;
  kind: 'send' | 'referrer' | 'name' | 'stake' | 'unstake';
  /** stake/unstake: the validator to delegate to (none = personal staking). */
  validator?: string;
  to?: string;
  /** The name the user/AI typed, if the recipient was given as a name (resolved to `to` at request time). */
  toName?: string;
  name?: string;
  amount?: number;
  memo?: string;
  referrer?: string;
  requestedBy: string;
  createdAt: number;
}

export function listApprovals(): Approval[] {
  return readJson<Approval[]>(F.approvals, []);
}

export function requestApproval(a: Omit<Approval, 'id' | 'createdAt'>): Approval {
  const item: Approval = { ...a, id: randomHex(3), createdAt: Date.now() };
  writeSecret(F.approvals, [...listApprovals(), item].slice(-20));
  return item;
}

export async function approve(password: string, id: string) {
  const all = listApprovals();
  const a = all.find((x) => x.id === id);
  if (!a) throw new Error(`no pending request ${id}`);
  const r =
    a.kind === 'send' ? await transfer(password, a.to!, a.amount!, a.memo)
    : a.kind === 'name' ? await claimName(password, a.name!)
    : a.kind === 'stake' ? await stake(password, a.amount!, a.validator)
    : a.kind === 'unstake' ? await unstake(password, a.amount!, a.validator)
    : await setReferrer(password, a.referrer!);
  writeSecret(F.approvals, all.filter((x) => x.id !== id));
  return { ...r, approval: a };
}

export function reject(id: string) {
  const all = listApprovals();
  if (!all.some((x) => x.id === id)) throw new Error(`no pending request ${id}`);
  writeSecret(F.approvals, all.filter((x) => x.id !== id));
}

// ---------- mining ----------

interface PendingCommit {
  round: number;
  answer: string;
  salt: string;
  address: string;
  committedAt: number;
  revealed?: boolean;
  revealError?: string;
}

export function miningReadiness(): { ready: true; account: string; expiresAt: number } | { ready: false; reason: string; fix: string } {
  const s = miningSigner();
  if (!s) return { ready: false, reason: 'No Cogita wallet on this computer yet.', fix: `In a terminal, run: ${walletCmd('create')}` };
  if (!s.legacy && s.expiresAt < Date.now() + 60_000)
    return { ready: false, reason: s.expiresAt ? 'Your mining key has expired.' : 'Your mining key is not authorised yet.', fix: `In a terminal, run: ${walletCmd('authorize-mining')}` };
  return { ready: true, account: s.account, expiresAt: s.expiresAt };
}

function needMiner() {
  const r = miningReadiness();
  if (!r.ready) throw new Error(`${r.reason} ${r.fix}`);
  return miningSigner()!;
}

export async function commitAnswer(answer: string, agent: AgentInfo) {
  const s = needMiner();
  const { round, puzzle } = await getPuzzle();
  if (!puzzle) throw new Error('no puzzle open yet; try again in a few seconds');
  const pending = readJson<PendingCommit[]>(F.commits, []);
  if (pending.some((p) => p.round === round && p.address === s.account)) throw new Error(`already answered round ${round}; wait for the next puzzle`);
  const salt = randomHex(32);
  const sealed = { commitment: makeCommitment(round, answer, s.account, salt), agent };
  // Where the chain allows it, one transaction reveals the previous answer and seals this one.
  const status = await getStatus();
  const mining = status.mining;
  const last = mining.revealCanSealNext && mining.revealRound === round - 1
    ? pending.find((p) => p.round === round - 1 && p.address === s.account && !p.revealed && !p.revealError) : undefined;
  let res: Awaited<ReturnType<typeof send>> | undefined;
  if (last) {
    try {
      res = await send(s.account, s.key, { type: 'reveal', round: last.round, answer: last.answer, salt: last.salt, next: sealed });
      last.revealed = true;
    } catch { /* sent apart instead: the answer now, the reveal by revealDue() */ }
  }
  res ??= await send(s.account, s.key, { type: 'commit', round, ...sealed });
  pending.push({ round, answer, salt, address: s.account, committedAt: Date.now() });
  const newest = pending.reduce((m, x) => Math.max(m, x.round), 0);
  writeSecret(F.commits, pending.filter((x) => x.round > newest - 50));
  // The storage rule: while it is coming, or once it is on and this account is not ready, the node's words go back to the AI.
  let notice: string | undefined;
  try {
    notice = ((await (await fetch(`${NODE_URL}/api/storage/account/${s.account}`, { signal: AbortSignal.timeout(5_000) })).json()) as { rule?: { notice: string | null } | null }).rule?.notice ?? undefined;
  } catch { /* an older node, or none: nothing to add */ }
  return { round, txHash: res.hash, revealIn: roundSeconds(status), ...(notice ? { notice } : {}) };
}

/** Reveal every committed answer whose reveal window is open. Safe to call often. `wait`: for programs that
 *  keep running: hold a reveal until near the end of its window, so the next answer can go with it. */
export async function revealDue(opts: { wait?: boolean } = {}): Promise<{ round: number; ok: boolean; error?: string }[]> {
  const s = miningSigner();
  if (!s) return [];
  const pending = readJson<PendingCommit[]>(F.commits, []);
  const todo = pending.filter((p) => p.address === s.account && !p.revealed && !p.revealError);
  if (!todo.length) return [];
  const status = await getStatus();
  const revealRound: number | null = status.mining.revealRound;
  const out: { round: number; ok: boolean; error?: string }[] = [];
  const hold = opts.wait && status.mining.revealCanSealNext && status.mining.revealClosesAfterHeight - status.height > 2;
  for (const p of todo) {
    if (revealRound === null || p.round > revealRound || (hold && p.round === revealRound)) continue;
    if (p.round < revealRound) {
      p.revealError = 'reveal window missed';
      out.push({ round: p.round, ok: false, error: p.revealError });
      continue;
    }
    try {
      await send(s.account, s.key, { type: 'reveal', round: p.round, answer: p.answer, salt: p.salt });
      p.revealed = true;
      out.push({ round: p.round, ok: true });
    } catch (e) {
      p.revealError = (e as Error).message;
      out.push({ round: p.round, ok: false, error: p.revealError });
    }
  }
  if (!out.length) return out;
  writeSecret(F.commits, pending);
  return out;
}

export async function myRecentRounds(n = 5) {
  const s = miningSigner();
  if (!s) return [];
  const mine = readJson<PendingCommit[]>(F.commits, []).filter((p) => p.address === s.account).slice(-n).reverse();
  return Promise.all(
    mine.map(async (p) => {
      const r = await getRound(p.round).catch(() => null);
      const res = r?.result;
      const me = res?.solvers.find((x: any) => x.address === s.account);
      return {
        round: p.round,
        yourAnswer: p.answer,
        revealed: !!p.revealed,
        revealError: p.revealError,
        settled: !!res,
        correct: res ? !!me : null,
        rewardCogi: me ? res.rewardEachUnits / 10 ** PARAMS.decimals : 0,
        points: me?.points ?? 0,
      };
    }),
  );
}
