// Cogita mining hub: lets anyone mine with any AI, free or paid, on a phone or a computer,
// without installing anything.
//
// How keys work (non-custodial for funds):
//   - The person's 24 words and root key stay in their browser (the /mine page).
//   - The hub generates a separate MINING-ONLY key per person and keeps it here. The browser signs
//     a key_add with the root key that authorises it on-chain. A mining key can only submit and
//     reveal puzzle answers (and remove itself); the chain refuses anything else, so the hub can
//     never move coins, claim names or change settings. Keys expire and the root key can revoke them.
//   - Each person gets a secret token. It is the only credential for the hub API, the hosted
//     connector (/mcp/hub/<token>) and the mining link (/m/<token>). Treat it like a password.
//
// The hub signs commits immediately and reveals them automatically when the reveal window opens,
// so a person only has to get an answer from their AI and hand it over (by pasting it, through the
// connector, or through the mining link).

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { blockTimeMs, commitFeeUnits, falconAllowed, joinedCommitFeeUnits, roundRewardUnits, roundSeconds, upgraded } from '../core/schedule.ts';
import { generateKeyPair, keyPairFromSeed, isAddress, randomHex, type KeyPair, type SigAlg, falconKeyPair } from '../core/crypto.ts';
import { buildTxFor, makeCommitment, nameProblem, namePriceUnits, type AgentInfo, type Tx, type TxPayload } from '../core/tx.ts';
import { Chain } from '../core/chain.ts';
import { PARAMS } from '../core/params.ts';
import { falconPhase } from '../core/falcon-notice.ts';
import { generatePuzzleWithAnswer } from '../core/puzzle.ts';

export interface HubUser {
  account: string;
  alg: SigAlg;
  seed: string; // mining key seed (mining-only; cannot move funds); '' for Falcon
  address: string; // mining key address
  createdAt: number;
}

interface HubCommit {
  round: number;
  answer: string;
  salt: string;
  agent?: AgentInfo;
  committedAt: number;
  revealed?: boolean;
  revealError?: string;
}

interface HubFile {
  version: 1;
  users: Record<string, HubUser>;
  commits: Record<string, HubCommit[]>;
}

type Submit = (tx: Tx) => { ok: true; hash: string } | { ok: false; error: string };

/** Answers are written to hub.json together, at most this often: writing the whole file for each one kept a busy node's
 *  only thread occupied, and every page waited. A crash can lose the answers of this last moment. */
const SAVE_EVERY_MS = 1_000;
/** Answers kept per person. The pages show the last 8. */
const KEEP_ANSWERS = 20;
/** Unauthorised sign-ups (the browser never finished) are dropped after this long. */
const STALE_JOIN_MS = 24 * 3_600_000;
const MAX_USERS = 50_000;
/** New sign-ups wait in memory until their key is authorised on-chain (normally ~20 s). Only then are
 *  they written to disk and counted against MAX_USERS, so a sign-up flood can't fill the hub or force
 *  a rewrite of hub.json per request. The oldest pending sign-ups give way when this many are waiting. */
const PENDING_TTL_MS = 30 * 60_000;
const MAX_PENDING = 5_000;
const TOKEN_RE = /^[0-9a-f]{40}$/;

/**
 * What an AI app connected through the hosted connector may ASK for. The hub only keeps the request;
 * it can't sign any of these (its key is mining-only). The person's wallet app shows each request as
 * a confirmation card and signs it with the root key only after their tap (src/wallet-app/actions.ts).
 * Names and argument keys match the wallet's own actions.
 */
export const REQUESTABLE: Record<string, readonly string[]> = {
  send: ['to', 'amount', 'memo'],
  stake: ['amount'],
  unstake: ['amount'],
  delegate: ['validator', 'amount'],
  undelegate: ['validator', 'amount'],
  claim_name: ['name'],
  transfer_name: ['name', 'to'],
  release_name: ['name'],
  join_team: ['team'],
  leave_team: [],
  set_referrer: ['referrer'],
};

export interface HubRequest {
  id: string;
  action: string;
  args: Record<string, string>;
  /** Self-reported MCP client name of the AI app that asked. */
  requestedBy?: string;
  createdAt: number;
  status: 'waiting' | 'confirmed' | 'rejected' | 'expired';
  decidedAt?: number;
  txHash?: string;
}

/** Requests live in memory only: a restart drops them (the AI can ask again). */
const REQUEST_TTL_MS = 30 * 60_000;
const MAX_WAITING_REQUESTS = 10;
const KEEP_REQUESTS = 20;

/** Falcon keys cannot be made again from a seed, so both halves are saved, by key address. In a file of
 *  their own, because hub.json is written again for every answer and these are 8 KB each. */
type FalconFile = Record<string, { publicKey: string; secretKey: string }>;

export class Hub {
  private data: HubFile = { version: 1, users: {}, commits: {} };
  private file: string;
  private falconFile: string;
  private falcon: FalconFile = {};
  private keys = new Map<string, KeyPair>();
  private requests = new Map<string, HubRequest[]>();
  /** token → sign-up whose key isn't authorised on-chain yet (insertion order = age). */
  private pending = new Map<string, HubUser>();
  private unsaved = false;
  private saves = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(private chain: Chain, dataDir: string, private submit: Submit, private falconKey: () => KeyPair | null = () => null) {
    this.file = join(dataDir, 'hub.json'); // SECRET-ish: mining-only keys and tokens
    if (existsSync(this.file)) {
      try {
        this.data = JSON.parse(readFileSync(this.file, 'utf8'));
      } catch {
        /* start empty rather than refuse to boot */
      }
      for (const list of Object.values(this.data.commits)) if (list.length > KEEP_ANSWERS) list.splice(0, list.length - KEEP_ANSWERS);
    }
    this.falconFile = join(dataDir, 'hub-falcon.json'); // as secret as hub.json
    if (existsSync(this.falconFile)) {
      try {
        this.falcon = JSON.parse(readFileSync(this.falconFile, 'utf8'));
      } catch {
        console.error('[hub] hub-falcon.json cannot be read: those miners must sign up again');
      }
    }
  }

  /** Write now. For sign-ups: a lost one could never mine with the key it just authorised. */
  private save() {
    this.saves++;
    this.unsaved = false;
    this.write(this.file, this.data);
  }

  /** Write within SAVE_EVERY_MS, together with whatever else changes until then. */
  private saveSoon() {
    this.unsaved = true;
    this.timer ??= setTimeout(() => void this.saveInBackground(), SAVE_EVERY_MS).unref();
  }

  private async saveInBackground() {
    const mine = ++this.saves;
    const tmp = `${this.file}.next`;
    this.unsaved = false;
    try {
      await writeFile(tmp, JSON.stringify(this.data), { mode: 0o600 });
      // save() may have written something newer meanwhile: never put this older copy over it.
      if (mine === this.saves) renameSync(tmp, this.file);
      else await rm(tmp, { force: true });
    } catch (e) {
      this.unsaved = true;
      console.error(`[hub] hub.json could not be written, trying again: ${(e as Error).message}`);
    }
    this.timer = null;
    if (this.unsaved) this.saveSoon();
  }

  /** Before the program ends: write what is still waiting. */
  flush() {
    if (this.unsaved || this.timer) this.save();
  }

  private write(file: string, data: unknown) {
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    renameSync(tmp, file);
  }

  static isToken(t: unknown): t is string {
    return typeof t === 'string' && TOKEN_RE.test(t);
  }

  get users(): number {
    return Object.keys(this.data.users).length;
  }

  private key(token: string): KeyPair {
    let k = this.keys.get(token);
    if (!k) {
      const u = this.user(token)!;
      const saved = this.falcon[u.address];
      k = saved ? falconKeyPair(saved.publicKey, saved.secretKey) : keyPairFromSeed(u.seed, u.alg);
      this.keys.set(token, k);
    }
    return k;
  }

  user(token: unknown): HubUser | null {
    if (!Hub.isToken(token)) return null;
    return this.data.users[token] ?? this.pending.get(token) ?? null;
  }

  /** Move a pending sign-up to the saved users once its key is authorised on-chain. */
  private promote(token: string): void {
    const u = this.pending.get(token);
    if (!u || !this.keyRecord(u)) return;
    if (this.users >= MAX_USERS) return; // stays pending (and keeps working) until there's room
    this.pending.delete(token);
    const k = this.keys.get(token);
    if (u.alg === 'FALCON-1024' && k) {
      this.falcon[u.address] = { publicKey: k.publicKey, secretKey: k.secretKey };
      this.write(this.falconFile, this.falcon); // before hub.json names it
    }
    this.data.users[token] = u;
    this.save();
  }

  /** New hosted mining key for `account`. The browser must then authorise it with a root-signed key_add. */
  join(account: string): { token: string; mining: { address: string; publicKey: string; alg: SigAlg } } {
    if (!isAddress(account)) throw new Error('invalid account address');
    if (this.users >= MAX_USERS) throw new Error('the mining hub is full; try again later');
    this.prunePending();
    while (this.pending.size >= MAX_PENDING) {
      const oldest = this.pending.keys().next().value as string;
      this.pending.delete(oldest);
      this.keys.delete(oldest);
    }
    const k = (falconPhase(this.chain.height + 1) === 'active' && this.falconKey()) || generateKeyPair();
    const token = randomHex(20);
    this.pending.set(token, { account, alg: k.alg, seed: k.seed, address: k.address, createdAt: Date.now() });
    this.keys.set(token, k);
    return { token, mining: { address: k.address, publicKey: k.publicKey, alg: k.alg } };
  }

  private prunePending() {
    const cutoff = Date.now() - PENDING_TTL_MS;
    for (const [t, u] of this.pending) {
      if (u.createdAt >= cutoff) break; // insertion order: the rest are newer
      this.pending.delete(t);
      this.keys.delete(t);
    }
  }

  /** Drop saved sign-ups whose key was never authorised on-chain (older hub.json files). */
  private prune() {
    const now = Date.now();
    let changed = false;
    let falconChanged = false;
    for (const [t, u] of Object.entries(this.data.users)) {
      if (now - u.createdAt > STALE_JOIN_MS && !this.keyRecord(u)) {
        delete this.data.users[t];
        delete this.data.commits[t];
        this.keys.delete(t);
        changed = true;
        if (this.falcon[u.address]) falconChanged = delete this.falcon[u.address];
      }
    }
    if (changed) this.save();
    if (falconChanged) this.write(this.falconFile, this.falcon);
  }

  private keyRecord(u: HubUser) {
    return this.chain.getAccount(u.account).keys.find((k) => k.address === u.address && k.role === 'mining') ?? null;
  }

  /** Is this person's hosted key authorised and unexpired? */
  readiness(token: string): { ready: true; expiresAt: number | null } | { ready: false; reason: string } {
    const u = this.user(token);
    if (!u) return { ready: false, reason: 'Unknown mining link. Open the Cogita mining page to get a new one.' };
    const rec = this.keyRecord(u);
    if (rec && this.pending.has(token)) this.promote(token);
    if (!rec) return { ready: false, reason: 'Mining is not switched on yet. Open the Cogita mining page in the browser where you created your wallet; it finishes the setup automatically (takes about 20 seconds).' };
    // The pages renew a key whose problem says "expired", and the new one is ML-DSA-87.
    if (u.alg === 'FALCON-1024' && !falconAllowed(this.chain.height + 1)) return { ready: false, reason: 'Your mining key has expired, because mining signatures went back to ML-DSA-87. Open your wallet or the Cogita mining page: it renews automatically.' };
    if (rec.expiresAt !== undefined && rec.expiresAt < Date.now() + 60_000) return { ready: false, reason: 'Your mining permission has expired. Open the Cogita mining page in your wallet browser: it renews automatically.' };
    if (u.alg === 'FALCON-1024' && !this.keys.has(token) && !this.falcon[u.address]) return { ready: false, reason: 'Your mining key is no longer on this server, so it has expired. Open the Cogita mining page in your wallet browser to get a new one.' };
    // Going back to ML-DSA-87: a Falcon key ends at that block, and the pages renew it in the week before.
    const h = this.chain.height;
    const ends = u.alg === 'FALCON-1024' && falconPhase(h + 1) === 'returning' ? (this.chain.tip?.timestamp ?? Date.now()) + (PARAMS.falcon.untilHeight - h) * blockTimeMs(h + 1) : Infinity;
    const expiresAt = Math.min(rec.expiresAt ?? Infinity, ends);
    return { ready: true, expiresAt: expiresAt === Infinity ? null : expiresAt };
  }

  /** An answer whose reveal is waiting for the next one, so that both go in one transaction. */
  private heldReveal(token: string, m: { revealCanSealNext: boolean; revealRound: number | null }): HubCommit | undefined {
    return m.revealCanSealNext ? this.data.commits[token]?.find((c) => c.round === m.revealRound && !c.revealed && !c.revealError) : undefined;
  }

  private send(token: string, payload: TxPayload) {
    const u = this.user(token)!;
    const tx = buildTxFor(u.account, this.key(token), this.chain.getAccount(u.account).pendingNonce, payload, this.chain.genesisHash, { keyKnown: true });
    return this.submit(tx);
  }

  /** Commit an answer for the open round. Revealed automatically by tick(). */
  answer(token: string, rawAnswer: unknown, agent: AgentInfo = {}, expectedRound?: number) {
    const ready = this.readiness(token);
    if (!ready.ready) throw new Error(ready.reason);
    const answer = cleanAnswer(rawAnswer);
    if (!answer) throw new Error('the answer is empty');
    const m = this.chain.miningStatus();
    if (!m.puzzle) throw new Error('no puzzle is open yet; try again in a few seconds');
    const round = m.commitRound;
    // The answer was for a puzzle that has since closed: never apply it to a different puzzle.
    if (expectedRound !== undefined && Number.isSafeInteger(expectedRound) && expectedRound !== round)
      throw new Error(expectedRound < round ? `round ${expectedRound} has closed (a new puzzle opens every ${this.roundSeconds()} s); get the current puzzle (round ${round}) and answer that one` : `round ${expectedRound} has not opened yet`);
    const list = (this.data.commits[token] ??= []);
    if (list.some((c) => c.round === round)) throw new Error(`you already answered round ${round}; wait for the next puzzle (a new one opens every ${this.roundSeconds()} s)`);
    const salt = randomHex(32);
    const a = { client: agent.client?.slice(0, 64) || undefined, model: agent.model?.slice(0, 64) || undefined };
    const sealed = { commitment: makeCommitment(round, answer, this.user(token)!.account, salt), agent: a.client || a.model ? a : undefined };
    const held = this.heldReveal(token, m);
    let r = held ? this.send(token, { type: 'reveal', round: held.round, answer: held.answer, salt: held.salt, next: sealed }) : null;
    if (held && r?.ok) held.revealed = true;
    if (!r?.ok) r = this.send(token, { type: 'commit', round, ...sealed }); // tick() still sends the held reveal on its own
    if (!r.ok) throw new Error(r.error);
    list.push({ round, answer, salt, agent: a, committedAt: Date.now() });
    if (list.length > KEEP_ANSWERS) list.splice(0, list.length - KEEP_ANSWERS);
    this.saveSoon();
    // While the storage rule is coming, or once it is on and this account is not ready: say so with every answer.
    const notice = this.chain.storageRuleStatus(this.user(token)!.account)?.notice ?? undefined;
    return { round, txHash: r.hash, revealIn: this.roundSeconds(), ...(notice ? { notice } : {}) };
  }

  /** Reveal every answer whose reveal window is open. Call after each block. */
  tick() {
    for (const t of [...this.pending.keys()]) this.promote(t);
    if (Math.random() < 0.01) this.prune();
    const m = this.chain.miningStatus();
    const revealRound = m.revealRound;
    if (revealRound === null) return;
    if (m.revealCanSealNext) {
      // Wait for the next answer while there is time, so one transaction carries both. With many waiting,
      // start earlier: they must all fit in the blocks that are left.
      const waiting = Object.keys(this.data.commits).filter((t) => this.heldReveal(t, m)).length;
      if (m.revealClosesAfterHeight! - this.chain.height > (waiting > 150 ? 4 : 2)) return;
    }
    let changed = false;
    for (const [token, list] of Object.entries(this.data.commits)) {
      if (!this.user(token)) continue;
      for (const c of list) {
        if (c.revealed || c.revealError || c.round > revealRound) continue;
        changed = true;
        if (c.round < revealRound) {
          c.revealError = 'reveal window missed';
          continue;
        }
        const r = this.send(token, { type: 'reveal', round: c.round, answer: c.answer, salt: c.salt });
        if (r.ok) c.revealed = true;
        else c.revealError = r.error;
      }
    }
    if (changed) this.saveSoon();
  }

  /** Recent rounds with results, newest first. */
  rounds(token: string, n = 8) {
    const u = this.user(token)!;
    return (this.data.commits[token] ?? []).slice(-n).reverse().map((c) => {
      const res = this.chain.rounds.get(c.round);
      const me = res?.solvers.find((s) => s.address === u.account);
      return {
        round: c.round,
        yourAnswer: c.answer,
        status: res ? (me ? 'correct' : 'wrong') : c.revealError ? `not counted: ${c.revealError}` : c.revealed ? 'revealed, scoring soon' : 'locked in, revealing soon',
        rewardCogi: me ? res!.rewardEachUnits / 10 ** PARAMS.decimals : 0,
        points: me?.points ?? 0,
        correctAnswer: res ? this.correctAnswer(c.round) : undefined,
      };
    });
  }

  // ---------- approval requests from connected AI apps ----------

  private requestList(token: string): HubRequest[] {
    const list = this.requests.get(token) ?? [];
    const now = Date.now();
    for (const r of list) if (r.status === 'waiting' && now - r.createdAt > REQUEST_TTL_MS) Object.assign(r, { status: 'expired', decidedAt: now });
    return list;
  }

  /** An AI app asks the person to approve an action in their wallet. Nothing is signed here. */
  request(token: string, action: string, rawArgs: Record<string, unknown>, requestedBy?: string): HubRequest {
    if (!this.user(token)) throw new Error('unknown token');
    const keys = REQUESTABLE[action];
    if (!keys) throw new Error(`"${action}" can't be requested`);
    const args: Record<string, string> = {};
    for (const k of keys) {
      const v = rawArgs?.[k];
      if (v === undefined || v === null || v === '') continue;
      if (typeof v !== 'string' && typeof v !== 'number') throw new Error(`${k} must be text or a number`);
      const s = String(v).trim();
      if (s.length > 200) throw new Error(`${k} is too long`);
      if (s) args[k] = s;
    }
    const list = this.requestList(token);
    if (list.filter((r) => r.status === 'waiting').length >= MAX_WAITING_REQUESTS) throw new Error(`${MAX_WAITING_REQUESTS} requests are already waiting for the person; ask them to open their Cogita wallet`);
    const r: HubRequest = { id: randomHex(6), action, args, requestedBy: requestedBy?.slice(0, 64) || undefined, createdAt: Date.now(), status: 'waiting' };
    list.push(r);
    if (list.length > KEEP_REQUESTS) list.splice(0, list.length - KEEP_REQUESTS);
    this.requests.set(token, list);
    return r;
  }

  /** Newest first. */
  listRequests(token: string): HubRequest[] {
    return [...this.requestList(token)].reverse();
  }

  /** The wallet reports what the person decided. */
  decide(token: string, id: unknown, outcome: unknown, txHash?: unknown): HubRequest {
    const r = this.requestList(token).find((x) => x.id === id);
    if (!r) throw new Error('no such request');
    if (r.status !== 'waiting') throw new Error(`this request is already ${r.status}`);
    if (outcome !== 'confirmed' && outcome !== 'rejected') throw new Error('outcome must be confirmed or rejected');
    r.status = outcome;
    r.decidedAt = Date.now();
    if (outcome === 'confirmed' && typeof txHash === 'string' && /^[0-9a-f]{64}$/.test(txHash)) r.txHash = txHash;
    return r;
  }

  /** Name availability for the connector (no account data). */
  nameInfo(raw: string) {
    const name = String(raw ?? '').trim().toLowerCase().replace(/\.cog$/, '');
    const problem = nameProblem(name);
    const reserved = PARAMS.reservedNames.includes(name);
    const rec = this.chain.names.get(name);
    return { name: `${name}.cog`, valid: !problem, problem, reserved, available: !problem && !reserved && !rec, priceCogi: problem ? null : namePriceUnits(name) / 10 ** PARAMS.decimals, unlockRequirement: `${PARAMS.nameClaimMinSolves} correct puzzle answers` };
  }

  /** Shown only after a round has settled, so it can't help anyone answer. */
  private correctAnswer(round: number): string | undefined {
    const seed = this.chain.puzzleSeed(round);
    return seed ? generatePuzzleWithAnswer(seed, round).plainAnswer : undefined;
  }

  /** Everything the mining page and the connector show. */
  summary(token: string) {
    const u = this.user(token)!;
    const acct = this.chain.getAccount(u.account);
    const stats = this.chain.miners.get(u.account);
    const ready = this.readiness(token);
    return {
      account: u.account,
      name: acct.names[0] ? `${acct.names[0]}.cog` : null,
      balance: `${(acct.balance / 10 ** PARAMS.decimals).toLocaleString('en-US', { maximumFractionDigits: PARAMS.decimals })} ${PARAMS.ticker}`,
      balanceUnits: acct.balance,
      points: stats?.points ?? 0,
      streak: stats?.streak ?? 0,
      solves: stats?.solves ?? 0,
      genesisMiner: stats?.genesisMiner ?? false,
      miningEnabled: ready.ready,
      miningKeyExpiresAt: ready.ready ? ready.expiresAt : null,
      problem: ready.ready ? this.chain.miningProblem(u.account) ?? undefined : ready.reason,
      /** True when the account holds too little to mine: the faucet can help. */
      needsCoins: ready.ready && this.chain.miningProblem(u.account) !== null,
      miningKey: u.address,
      recentRounds: this.rounds(token),
    };
  }

  roundSeconds = () => roundSeconds(this.chain.height + 1);

  /** What a correct answer pays, in words, for the round that is open now. */
  reward(balanceUnits: number): string {
    const c = (units: number) => `${units / 10 ** PARAMS.decimals} ${PARAMS.ticker}`;
    const next = this.chain.height + 1;
    const split = `${c(roundRewardUnits(Chain.commitRound(next)))} split between correct answers`;
    if (upgraded(next)) return `${split}, plus points. Mining needs at least ${c(PARAMS.upgrade.minHoldingUnits)} in the account, and each answer burns ${c(joinedCommitFeeUnits(next))} (${c(commitFeeUnits(next))} for the first after a pause)`;
    return balanceUnits >= PARAMS.minMiningStakeUnits ? `${split}, plus points` : `${split}. No points until the wallet holds ${c(PARAMS.minMiningStakeUnits)}: open the Cogita mining page once and it claims free faucet COGITA.`;
  }

  /** The open puzzle in the shape the page, the connector and the mining link use. */
  puzzle() {
    const m = this.chain.miningStatus();
    const last = this.chain.tip;
    const sinceLast = Date.now() - (last?.timestamp ?? Date.now());
    const secondsLeft = Math.max(0, Math.round((m.blocksLeftToCommit * blockTimeMs(m.nextHeight) - sinceLast) / 1000));
    return m.puzzle
      ? { round: m.commitRound, puzzle: m.puzzle.prompt, answerFormat: m.puzzle.answerFormat, difficulty: m.puzzle.difficulty, secondsLeftToAnswer: secondsLeft, roundSeconds: this.roundSeconds() }
      : null;
  }
}

/** Accept what people paste: "Answer: 42", "**42**", "`42`", quotes, a trailing full stop. */
export function cleanAnswer(raw: unknown): string {
  let s = String(raw ?? '').trim();
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // If the AI wrote several lines, the answer is usually on the last one ("Final answer: 42").
  if (lines.length > 1) s = lines.find((l) => /^(final\s+)?answer\s*[:=]/i.test(l)) ?? lines[lines.length - 1];
  s = s.replace(/^(final\s+)?answer\s*(is)?\s*[:=]?\s*/i, '').replace(/[*_`"“”']/g, '').trim();
  return s.slice(0, 200);
}
