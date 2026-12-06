// The Cogito state machine: blocks, accounts and keys, mining rounds, settlement,
// Season 1 points and referrals.
//
// Mining ("Proof of Thought") works in rounds of PARAMS.roundBlocks blocks:
//   round k puzzle  = generated from the hash of block k*R (nobody knows it earlier)
//   commit window   = blocks k*R+1 .. (k+1)*R        miners post SHA3(answer|account|salt)
//   reveal window   = blocks (k+1)*R+1 .. (k+2)*R    miners reveal answer + salt
//   settlement      = end of block (k+2)*R: the round reward is split equally
//                     between every account whose revealed answer is correct.
//
// Accounts and keys: an account's address is its root key's address. The root key can
// register device keys (send, with an optional daily limit) and mining keys (commit/reveal
// only, optional expiry). Rewards always go to the account, never to the key.

import { PARAMS } from './params.ts';
import { addressFromPublicKey, canonicalJson, isAddress, sha3Hex, sign, utf8ToBytes, verify, type KeyPair, type SigAlg } from './crypto.ts';
import { checkTxStateless, verifyTxSignature, makeCommitment, namePriceUnits, normalizeAnswer, signerAddress, txHash, type AgentInfo, type Tx } from './tx.ts';
import { generatePuzzle, generatePuzzleWithAnswer, type Puzzle } from './puzzle.ts';

export interface GenesisValidator {
  address: string;
  alg: SigAlg;
  publicKey: string;
}

export interface Genesis {
  chainId: string;
  timestamp: number;
  message: string;
  validators: GenesisValidator[];
  allocations: { address: string; units: number; label?: string }[];
}

export interface Block {
  height: number;
  prevHash: string;
  timestamp: number;
  proposer: string;
  txRoot: string;
  stateRoot: string;
  txs: Tx[];
  hash: string;
  signature: string;
}

export interface KeyRecord {
  address: string;
  role: 'device' | 'mining';
  alg: SigAlg;
  publicKey: string;
  expiresAt?: number;
  dailyLimitUnits?: number;
  label?: string;
  addedAtHeight: number;
  spentDay: number;
  spentUnits: number;
}

interface Account {
  balance: number;
  nonce: number;
  keys: Map<string, KeyRecord>;
  referrer?: string;
  /** The root public key, remembered from the account's first root-signed tx, so later txs can leave it out. */
  rootKey?: { alg: SigAlg; publicKey: string };
  /** Cogito names owned, in claim order; the first is the primary name. */
  names: string[];
}

interface CommitRecord {
  commitment: string;
  agent?: AgentInfo;
  height: number;
  txHash: string;
  /** Held at least PARAMS.minMiningStakeUnits when committing: only then do points and badges count. */
  staked: boolean;
}

/** txHash() serialises and hashes ~15 KB per transaction, so compute it once per object. */
const hashCache = new WeakMap<Tx, string>();
function hashOf(tx: Tx): string {
  let h = hashCache.get(tx);
  if (!h) hashCache.set(tx, (h = txHash(tx)));
  return h;
}

export interface RoundResult {
  round: number;
  puzzleKind: string;
  difficulty: number;
  commits: number;
  reveals: number;
  solvers: { address: string; agent: string; points: number }[];
  rewardEachUnits: number;
  settledAtHeight: number;
}

export interface MinerStats {
  address: string;
  solves: number;
  attempts: number;
  /** Total Season 1 points = miningPoints + referralPoints. */
  points: number;
  miningPoints: number;
  referralPoints: number;
  streak: number;
  bestStreak: number;
  lastSolvedRound: number | null;
  lastSolveTs: number;
  solveDays: number;
  lastSolveDay: number;
  pointsDay: number;
  pointsToday: number;
  referralDay: number;
  referralToday: number;
  directReferrals: number;
  activated: boolean;
  lastAgent: string;
  genesisMiner: boolean;
  firstSolveRound: number | null;
  lastActiveHeight: number;
}

export interface AgentStats {
  agent: string;
  solves: number;
  attempts: number;
  miners: number;
}

/**
 * One line of a miner's Season 1 points ledger. Each entry carries every input of the formula,
 * so anyone can recompute it by hand. The ledger is derived from the blocks (it is not part of
 * consensus state), so every follower node builds exactly the same ledger.
 */
export type PointsEntry =
  | {
      kind: 'mining';
      round: number; height: number; ts: number;
      difficulty: number;
      /** pointsPerDifficulty × difficulty */
      base: number;
      /** correct answers in a row, including this one */
      streak: number;
      /** min(streakBonusMax, streakBonus × (streak − 1)) */
      streakBonus: number;
      /** base + streakBonus, before the daily cap */
      raw: number;
      /** what was left of today's cap before this entry */
      capRoom: number;
      /** min(raw, capRoom): what was credited */
      points: number;
    }
  | {
      kind: 'referral';
      round: number; height: number; ts: number;
      /** the referee whose mining points produced this credit */
      from: string;
      /** 1 = direct referral, 2 = their referral, 3 = the next layer */
      layer: number;
      percent: number;
      /** the referee's credited mining points for that round */
      sourcePoints: number;
      /** your leftover fraction from earlier credits, in hundredths of a point */
      carryIn: number;
      /** floor((carryIn + sourcePoints × percent) / 100): whole points due */
      raw: number;
      /** (carryIn + sourcePoints × percent) mod 100: kept for your next credit */
      carryOut: number;
      /** what was left of today's referral cap before this entry */
      capRoom: number;
      points: number;
    }
  | {
      kind: 'referral_missed';
      round: number; height: number; ts: number;
      from: string; layer: number; percent: number; sourcePoints: number;
      /** you had not solved a puzzle in the last 7 days when the referee earned */
      reason: 'referrer_inactive';
      wouldHaveEarned: number;
    };

/** Older ledger entries are folded into this so totals still add up when the list is trimmed. */
export interface LedgerCarry {
  entries: number;
  mining: number;
  referral: number;
}

export type ReferralStatus = 'earning' | 'waiting' | 'not_started';

const LEDGER_MAX = 1_000;
const DAY_MS = 86_400_000;
export const GENESIS_MISMATCH = 'transaction was signed for a different Cogito chain (genesis mismatch): an old testnet or another network';

export function agentLabel(agent?: AgentInfo): string {
  const model = agent?.model?.trim();
  const client = agent?.client?.trim();
  if (model && client) return `${model} (via ${client})`;
  return model || client || 'unknown agent';
}

export function genesisHash(g: Genesis): string {
  return sha3Hex(`COGITO_GENESIS_V1|${canonicalJson(g)}`);
}

function headerBytes(b: Omit<Block, 'hash' | 'signature' | 'txs'>): Uint8Array {
  const { height, prevHash, timestamp, proposer, txRoot, stateRoot } = b;
  return utf8ToBytes(`COGITO_BLOCK_V1|${canonicalJson({ height, prevHash, timestamp, proposer, txRoot, stateRoot })}`);
}

function computeTxRoot(txs: Tx[]): string {
  return sha3Hex(txs.map(hashOf).join(''));
}

export class Chain {
  readonly genesis: Genesis;
  readonly blocks: Block[] = [];
  readonly hashes: string[] = []; // hashes[0] = genesis hash
  private accounts = new Map<string, Account>();
  private commits = new Map<number, Map<string, CommitRecord>>();
  private reveals = new Map<number, Map<string, { correct: boolean }>>();
  readonly rounds = new Map<number, RoundResult>();
  readonly miners = new Map<string, MinerStats>();
  readonly agents = new Map<string, AgentStats & { minerSet: Set<string> }>();
  private txIndex = new Map<string, { height: number; index: number }>();
  private accountTxs = new Map<string, string[]>();
  /** name → owner */
  readonly names = new Map<string, { owner: string; claimedAtHeight: number }>();
  /** Derived (not consensus): every points credit per account, newest last. */
  private ledgers = new Map<string, { carry: LedgerCarry; entries: PointsEntry[] }>();
  /** referrer → direct referees, in the order they joined. */
  private referees = new Map<string, string[]>();
  /** referrer → referee → referral points that referee has produced for them (all layers). */
  private referralFrom = new Map<string, Map<string, number>>();
  /**
   * referrer → fraction of a point still owed, in hundredths. Without it, 2% of a 30-point solve
   * (0.6) would round down to 0 every round and the 2% and 5% layers would almost never pay.
   */
  private referralCarry = new Map<string, number>();
  burnedUnits = 0;
  /** Pending transactions in arrival order. Read-only outside this class: change it only through
   *  addPending() / setMempool(), which keep the hash index and per-sender counts in step. */
  mempool: Tx[] = [];
  private mempoolIndex = new Map<string, Tx>();
  private pendingBySender = new Map<string, Tx[]>();
  /** Transactions whose signature was verified at mempool admission (no need to verify again when building a block). */
  private verified = new WeakSet<Tx>();

  constructor(genesis: Genesis) {
    if (genesis.chainId !== PARAMS.chainId) throw new Error(`genesis chainId ${genesis.chainId} != ${PARAMS.chainId}`);
    // There is no voting or fork choice yet, so two validators could each build a different chain.
    if (genesis.validators.length !== 1) throw new Error('this version supports exactly one validator (multi-validator consensus is not implemented yet)');
    this.genesis = genesis;
    this.hashes.push(genesisHash(genesis));
    for (const a of genesis.allocations) this.account(a.address).balance += a.units;
  }

  // ---------- queries ----------

  get height(): number {
    return this.hashes.length - 1;
  }

  /** Hash of this chain's genesis. Every tx must be signed for it. */
  get genesisHash(): string {
    return this.hashes[0];
  }

  get tipHash(): string {
    return this.hashes[this.hashes.length - 1];
  }

  get tipTimestamp(): number {
    return this.blocks.length ? this.blocks[this.blocks.length - 1].timestamp : this.genesis.timestamp;
  }

  private account(address: string): Account {
    let a = this.accounts.get(address);
    if (!a) {
      a = { balance: 0, nonce: 0, keys: new Map(), names: [] };
      this.accounts.set(address, a);
    }
    return a;
  }

  getAccount(address: string) {
    const a = this.accounts.get(address);
    const pending = this.pendingBySender.get(address)?.length ?? 0;
    return {
      balance: a?.balance ?? 0,
      nonce: a?.nonce ?? 0,
      pendingNonce: (a?.nonce ?? 0) + pending,
      referrer: a?.referrer ?? null,
      /** True once the chain knows the root public key: the wallet can then leave it out of txs. */
      rootKeyKnown: !!a?.rootKey,
      names: a?.names ?? [],
      keys: [...(a?.keys.values() ?? [])].map(({ spentDay: _d, spentUnits: _u, ...k }) => k),
    };
  }

  /** Newest first. `offset` skips that many of the newest (for paging). */
  accountTxHashes(address: string, limit = 50, offset = 0): string[] {
    const all = this.accountTxs.get(address) ?? [];
    const end = Math.max(0, all.length - offset);
    return all.slice(Math.max(0, end - limit), end).reverse();
  }

  accountTxCount(address: string): number {
    return this.accountTxs.get(address)?.length ?? 0;
  }

  /** Round whose commit window contains block `height`. */
  static commitRound(height: number): number {
    return Math.floor((height - 1) / PARAMS.roundBlocks);
  }

  /** Round whose reveal window contains block `height` (-1 if none). */
  static revealRound(height: number): number {
    return Chain.commitRound(height) - 1;
  }

  puzzleSeed(round: number): string | null {
    const h = round * PARAMS.roundBlocks;
    return h <= this.height ? this.hashes[h] : null;
  }

  puzzle(round: number): Puzzle | null {
    const seed = this.puzzleSeed(round);
    return seed ? generatePuzzle(seed, round) : null;
  }

  miningStatus() {
    const next = this.height + 1;
    const R = PARAMS.roundBlocks;
    const commitRound = Chain.commitRound(next);
    const revealRound = Chain.revealRound(next);
    const commitClosesAfterHeight = (commitRound + 1) * R;
    return {
      nextHeight: next,
      commitRound,
      commitClosesAfterHeight,
      blocksLeftToCommit: commitClosesAfterHeight - this.height,
      revealRound: revealRound >= 0 ? revealRound : null,
      revealClosesAfterHeight: revealRound >= 0 ? (revealRound + 2) * R : null,
      puzzle: this.puzzle(commitRound),
    };
  }

  // ---------- transactions ----------

  /** Which key signed `tx` and with what role, or an error. */
  private authorize(tx: Tx, timestamp: number): { role: 'root' | 'device' | 'mining'; key?: KeyRecord } | string {
    const signer = signerAddress(tx);
    if (signer === tx.from) return { role: 'root' };
    const key = this.accounts.get(tx.from)?.keys.get(signer);
    if (!key) return 'signing key is not authorised for this account';
    if (key.expiresAt !== undefined && timestamp > key.expiresAt) return 'signing key has expired';
    return { role: key.role, key };
  }

  /** Signature check for txs that leave out their public key: verify against the key stored on-chain. */
  private checkSignature(tx: Tx): string | null {
    if (tx.publicKey !== undefined) return null; // already verified by checkTxStateless
    const signer = tx.signer ?? tx.from;
    const acct = this.accounts.get(tx.from);
    const stored = signer === tx.from ? acct?.rootKey : acct?.keys.get(signer);
    if (!stored) return signer === tx.from ? 'the chain does not know this account\'s public key yet: include publicKey in its first transaction' : 'signing key is not authorised for this account';
    if (stored.alg !== tx.alg) return 'signature algorithm does not match the stored key';
    return verifyTxSignature(tx, stored.publicKey) ? null : 'invalid signature';
  }

  /** Full validation of `tx` for block `height` at `timestamp`. Mutates state only if valid and `apply` is set. */
  private processTx(tx: Tx, height: number, timestamp: number, apply: boolean, signatureChecked = false): string | null {
    const err = checkTxStateless(tx, { verifySignature: !signatureChecked });
    if (err) return err;
    if (tx.genesis !== this.genesisHash) return GENESIS_MISMATCH;
    if (!signatureChecked) {
      const sigErr = this.checkSignature(tx);
      if (sigErr) return sigErr;
    }
    const auth = this.authorize(tx, timestamp);
    if (typeof auth === 'string') return auth;
    const acct = this.accounts.get(tx.from) ?? { balance: 0, nonce: 0, keys: new Map<string, KeyRecord>(), names: [] as string[] };
    if (tx.nonce !== acct.nonce) return `bad nonce: expected ${acct.nonce}, got ${tx.nonce}`;
    const p = tx.payload;
    const hash = txHash(tx);
    const allowed: Record<string, string[]> = {
      root: ['transfer', 'commit', 'reveal', 'key_add', 'key_remove', 'set_referrer', 'name_claim', 'name_transfer', 'name_release'],
      device: ['transfer', 'commit', 'reveal', 'key_remove', 'set_referrer', 'name_claim', 'name_transfer', 'name_release'],
      mining: ['commit', 'reveal', 'key_remove'],
    };
    if (!allowed[auth.role].includes(p.type)) return `a ${auth.role} key cannot sign ${p.type} transactions`;

    if (p.type === 'transfer') {
      if (acct.balance < p.amount) return 'insufficient balance';
      const day = Math.floor(timestamp / DAY_MS);
      if (auth.key?.dailyLimitUnits !== undefined) {
        const spent = auth.key.spentDay === day ? auth.key.spentUnits : 0;
        if (spent + p.amount > auth.key.dailyLimitUnits) return 'device key daily limit reached';
      }
      if (!apply) return null;
      this.account(tx.from).balance -= p.amount;
      this.account(p.to).balance += p.amount;
      if (auth.key) {
        if (auth.key.spentDay !== day) {
          auth.key.spentDay = day;
          auth.key.spentUnits = 0;
        }
        auth.key.spentUnits += p.amount;
      }
      this.indexAccountTx(p.to, hash);
    } else if (p.type === 'commit') {
      if (p.round !== Chain.commitRound(height)) return `commit window for round ${p.round} is not open (open round: ${Chain.commitRound(height)})`;
      if (this.commits.get(p.round)?.has(tx.from)) return 'already committed this round';
      if (!apply) return null;
      if (!this.commits.has(p.round)) this.commits.set(p.round, new Map());
      this.commits.get(p.round)!.set(tx.from, { commitment: p.commitment, agent: p.agent, height, txHash: hash, staked: acct.balance >= PARAMS.minMiningStakeUnits });
      const m = this.minerStats(tx.from);
      m.attempts++;
      m.lastAgent = agentLabel(p.agent);
      m.lastActiveHeight = height;
      const ag = this.agentStats(m.lastAgent);
      ag.attempts++;
      ag.minerSet.add(tx.from);
      ag.miners = ag.minerSet.size;
    } else if (p.type === 'reveal') {
      if (p.round !== Chain.revealRound(height)) return `reveal window for round ${p.round} is not open`;
      const c = this.commits.get(p.round)?.get(tx.from);
      if (!c) return 'no commit found for this round';
      if (this.reveals.get(p.round)?.has(tx.from)) return 'already revealed';
      if (makeCommitment(p.round, p.answer, tx.from, p.salt) !== c.commitment) return 'reveal does not match commitment';
      if (!apply) return null;
      const seed = this.puzzleSeed(p.round)!;
      const correct = generatePuzzleWithAnswer(seed, p.round).plainAnswer === normalizeAnswer(p.answer);
      if (!this.reveals.has(p.round)) this.reveals.set(p.round, new Map());
      this.reveals.get(p.round)!.set(tx.from, { correct });
      this.minerStats(tx.from).lastActiveHeight = height;
    } else if (p.type === 'key_add') {
      const keyAddr = addressFromPublicKey(p.publicKey, p.alg);
      if (keyAddr === tx.from) return 'the root key is already the account key';
      if (acct.keys.has(keyAddr)) return 'key already registered';
      if (acct.keys.size >= PARAMS.maxKeysPerAccount) return 'too many keys on this account';
      if (p.expiresAt !== undefined && p.expiresAt <= timestamp) return 'expiry is in the past';
      if (!apply) return null;
      this.account(tx.from).keys.set(keyAddr, {
        address: keyAddr, role: p.role, alg: p.alg, publicKey: p.publicKey, expiresAt: p.expiresAt,
        dailyLimitUnits: p.dailyLimitUnits, label: p.label, addedAtHeight: height, spentDay: 0, spentUnits: 0,
      });
    } else if (p.type === 'key_remove') {
      if (!acct.keys.has(p.key)) return 'key not registered on this account';
      if (auth.role !== 'root' && p.key !== signerAddress(tx)) return 'only the root key can remove other keys';
      if (!apply) return null;
      this.account(tx.from).keys.delete(p.key);
    } else if (p.type === 'set_referrer') {
      if (acct.referrer) return 'referrer already set';
      if ((this.miners.get(tx.from)?.solves ?? 0) > 0) return 'referrer must be set before your first correct solve';
      const ref = this.accounts.get(p.referrer);
      if (!ref || ref.nonce === 0) return 'referrer account has no activity yet';
      // No cycles of any length: tx.from must not appear anywhere in the referrer's upline.
      let up: string | undefined = p.referrer;
      for (let i = 0; i < 10_000 && up; i++) {
        if (up === tx.from) return 'referral cycle not allowed';
        up = this.accounts.get(up)?.referrer;
      }
      if (!apply) return null;
      this.account(tx.from).referrer = p.referrer;
      this.minerStats(p.referrer).directReferrals++;
      let list = this.referees.get(p.referrer);
      if (!list) this.referees.set(p.referrer, (list = []));
      list.push(tx.from);
      this.indexAccountTx(p.referrer, hash);
    } else if (p.type === 'name_claim') {
      const solved = this.miners.get(tx.from)?.solves ?? 0;
      if (solved < PARAMS.nameClaimMinSolves) return `names unlock after ${PARAMS.nameClaimMinSolves} correct puzzle answers (you have ${solved})`;
      if (PARAMS.reservedNames.includes(p.name)) return 'this name is reserved';
      if (this.names.has(p.name)) return 'name already taken';
      if (acct.names.length >= PARAMS.maxNamesPerAccount) return `an account can hold at most ${PARAMS.maxNamesPerAccount} names`;
      const price = namePriceUnits(p.name);
      if (acct.balance < price) return `claiming this name burns ${price / 10 ** PARAMS.decimals} ${PARAMS.ticker}; balance too low`;
      if (!apply) return null;
      const a = this.account(tx.from);
      a.balance -= price;
      this.burnedUnits += price;
      a.names.push(p.name);
      this.names.set(p.name, { owner: tx.from, claimedAtHeight: height });
    } else if (p.type === 'name_transfer') {
      if (this.names.get(p.name)?.owner !== tx.from) return 'you do not own this name';
      if (p.to === tx.from) return 'already yours';
      if ((this.accounts.get(p.to)?.names.length ?? 0) >= PARAMS.maxNamesPerAccount) return 'recipient already holds the maximum number of names';
      if (!apply) return null;
      const a = this.account(tx.from);
      a.names = a.names.filter((n) => n !== p.name);
      this.account(p.to).names.push(p.name);
      this.names.set(p.name, { owner: p.to, claimedAtHeight: this.names.get(p.name)!.claimedAtHeight });
      this.indexAccountTx(p.to, hash);
    } else if (p.type === 'name_release') {
      if (this.names.get(p.name)?.owner !== tx.from) return 'you do not own this name';
      if (!apply) return null;
      const a = this.account(tx.from);
      a.names = a.names.filter((n) => n !== p.name);
      this.names.delete(p.name);
    }
    const from = this.account(tx.from);
    if (auth.role === 'root' && tx.publicKey !== undefined && !from.rootKey) from.rootKey = { alg: tx.alg, publicKey: tx.publicKey };
    from.nonce++;
    this.indexAccountTx(tx.from, hash);
    return null;
  }

  resolveName(name: string): string | null {
    return this.names.get(name)?.owner ?? null;
  }

  primaryName(address: string): string | null {
    return this.accounts.get(address)?.names[0] ?? null;
  }

  private indexAccountTx(address: string, hash: string) {
    let l = this.accountTxs.get(address);
    if (!l) this.accountTxs.set(address, (l = []));
    if (l[l.length - 1] !== hash) l.push(hash);
    if (l.length > 500) l.splice(0, l.length - 500);
  }

  /** Mempool admission. Validates against the next block. */
  // Cost per call is O(1) in the mempool size: cheap checks first, then one signature check.
  // (Before v0.5 every submission re-hashed the whole mempool: a flood could stall the node.)
  submitTx(tx: Tx): { ok: true; hash: string } | { ok: false; error: string } {
    const shapeErr = checkTxStateless(tx, { verifySignature: false });
    if (shapeErr) return { ok: false, error: shapeErr };
    const hash = hashOf(tx);
    if (this.txIndex.has(hash) || this.mempoolIndex.has(hash)) return { ok: false, error: 'duplicate tx' };
    if (tx.genesis !== this.genesisHash) return { ok: false, error: GENESIS_MISMATCH };
    const pendingFromSender = this.pendingBySender.get(tx.from) ?? [];
    const pendingCount = pendingFromSender.length;
    if (pendingCount >= PARAMS.maxPendingPerAccount) return { ok: false, error: 'too many pending txs from this account' };
    const acct = this.getAccount(tx.from);
    if (tx.nonce !== acct.pendingNonce) return { ok: false, error: `bad nonce: expected ${acct.pendingNonce}` };
    // Only now the expensive part: verify the signature, once.
    if (tx.publicKey !== undefined) {
      if (!verifyTxSignature(tx, tx.publicKey)) return { ok: false, error: 'invalid signature' };
    } else {
      const sigErr = this.checkSignature(tx);
      if (sigErr) return { ok: false, error: sigErr };
    }
    const now = Math.max(Date.now(), this.tipTimestamp + 1);
    if (pendingCount === 0) {
      const e = this.processTx(tx, this.height + 1, now, false, true);
      if (e) return { ok: false, error: e };
    } else {
      const auth = this.authorize(tx, now);
      if (typeof auth === 'string') return { ok: false, error: auth };
      if (tx.payload.type === 'transfer') {
        const spent = pendingFromSender.reduce((s, t) => s + (t.payload.type === 'transfer' ? t.payload.amount : 0), 0);
        if (acct.balance - spent < tx.payload.amount) return { ok: false, error: 'insufficient balance' };
      }
    }
    this.verified.add(tx);
    this.addPending(tx, hash);
    return { ok: true, hash };
  }

  private addPending(tx: Tx, hash: string) {
    this.mempool.push(tx);
    this.mempoolIndex.set(hash, tx);
    const list = this.pendingBySender.get(tx.from);
    if (list) list.push(tx);
    else this.pendingBySender.set(tx.from, [tx]);
  }

  /** Replace the mempool (after a block), rebuilding the index and counts. */
  private setMempool(list: Tx[]) {
    this.mempool = [];
    this.mempoolIndex.clear();
    this.pendingBySender.clear();
    for (const t of list) this.addPending(t, hashOf(t));
  }

  /** A pending transaction by hash, or undefined. */
  pendingTx(hash: string): Tx | undefined {
    return this.mempoolIndex.get(hash);
  }

  // ---------- settlement, points and referrals ----------

  private settleIfDue(height: number, timestamp: number): void {
    const R = PARAMS.roundBlocks;
    if (height % R !== 0 || height / R < 2) return;
    const round = height / R - 2;
    const commits = this.commits.get(round) ?? new Map<string, CommitRecord>();
    const reveals = this.reveals.get(round) ?? new Map<string, { correct: boolean }>();
    const solverAddrs = [...reveals.entries()].filter(([, r]) => r.correct).map(([a]) => a).sort();
    const rewardEach = solverAddrs.length ? Math.floor(PARAMS.roundRewardUnits / solverAddrs.length) : 0;
    const pz = generatePuzzle(this.puzzleSeed(round)!, round);
    const day = Math.floor(timestamp / DAY_MS);
    const solvers: RoundResult['solvers'] = [];

    for (const addr of solverAddrs) {
      this.account(addr).balance += rewardEach;
      const agent = agentLabel(commits.get(addr)?.agent);
      const m = this.minerStats(addr);
      m.solves++;
      m.streak = m.lastSolvedRound !== null && round - m.lastSolvedRound <= PARAMS.streakMaxGapRounds ? m.streak + 1 : 1;
      m.bestStreak = Math.max(m.bestStreak, m.streak);
      m.lastSolvedRound = round;
      m.lastSolveTs = timestamp;
      if (m.lastSolveDay !== day) {
        m.solveDays++;
        m.lastSolveDay = day;
      }
      if (m.pointsDay !== day) {
        m.pointsDay = day;
        m.pointsToday = 0;
      }
      // Anti-Sybil: unfunded accounts still share the reward, but earn no points and no badge.
      if (!commits.get(addr)?.staked) {
        this.agentStats(agent).solves++;
        solvers.push({ address: addr, agent, points: 0 });
        continue;
      }
      const base = PARAMS.pointsPerDifficulty * pz.difficulty;
      const streakBonus = Math.min(PARAMS.streakBonusMax, PARAMS.streakBonus * (m.streak - 1));
      const raw = base + streakBonus;
      const capRoom = Math.max(0, PARAMS.dailyPointsCap - m.pointsToday);
      const earned = Math.min(raw, capRoom);
      this.record(addr, { kind: 'mining', round, height, ts: timestamp, difficulty: pz.difficulty, base, streak: m.streak, streakBonus, raw, capRoom, points: earned });
      m.pointsToday += earned;
      m.miningPoints += earned;
      m.points += earned;
      if (m.firstSolveRound === null) {
        m.firstSolveRound = round;
        const solvedSoFar = [...this.miners.values()].filter((x) => x.firstSolveRound !== null).length;
        m.genesisMiner = solvedSoFar <= PARAMS.genesisMinerSlots;
      }
      if (!m.activated && m.solves >= PARAMS.referralActivationSolves && m.solveDays >= PARAMS.referralActivationDays) m.activated = true;
      this.agentStats(agent).solves++;
      solvers.push({ address: addr, agent, points: earned });
    }
    // Second pass, after every solver's activity is recorded, so the result never depends on ordering.
    for (const s of solvers) if (s.points > 0 && this.miners.get(s.address)!.activated) this.payReferrals(s.address, s.points, round, height, timestamp, day);
    // A wrong reveal breaks the streak.
    for (const [addr, r] of reveals) if (!r.correct) this.minerStats(addr).streak = 0;

    this.rounds.set(round, { round, puzzleKind: pz.kind, difficulty: pz.difficulty, commits: commits.size, reveals: reveals.size, solvers, rewardEachUnits: rewardEach, settledAtHeight: height });
    this.commits.delete(round);
    this.reveals.delete(round);
  }

  /** Referral points come from a separate pool; the referee's own points are never reduced. */
  private payReferrals(referee: string, earned: number, round: number, height: number, timestamp: number, day: number) {
    let up = this.accounts.get(referee)?.referrer;
    for (let level = 0; level < PARAMS.referralPercents.length && up; level++) {
      const r = this.minerStats(up);
      const percent = PARAMS.referralPercents[level];
      const carryIn = this.referralCarry.get(up) ?? 0;
      const hundredths = carryIn + earned * percent;
      const raw = Math.floor(hundredths / 100);
      const active = r.lastSolveTs > 0 && timestamp - r.lastSolveTs <= PARAMS.referrerActiveWindowMs;
      if (active) {
        if (r.referralDay !== day) {
          r.referralDay = day;
          r.referralToday = 0;
        }
        const capRoom = Math.max(0, PARAMS.referralDailyCap - r.referralToday);
        const amt = Math.min(raw, capRoom);
        const carryOut = hundredths % 100;
        this.referralCarry.set(up, carryOut);
        // Recorded even when the daily cap leaves 0, so the ledger shows why nothing was credited.
        if (raw > 0) {
          r.referralToday += amt;
          r.referralPoints += amt;
          r.points += amt;
          this.record(up, { kind: 'referral', round, height, ts: timestamp, from: referee, layer: level + 1, percent, sourcePoints: earned, carryIn, raw, carryOut, capRoom, points: amt });
          let from = this.referralFrom.get(up);
          if (!from) this.referralFrom.set(up, (from = new Map()));
          from.set(referee, (from.get(referee) ?? 0) + amt);
        }
      } else if (earned * percent >= 100) {
        this.record(up, { kind: 'referral_missed', round, height, ts: timestamp, from: referee, layer: level + 1, percent, sourcePoints: earned, reason: 'referrer_inactive', wouldHaveEarned: Math.floor((earned * percent) / 100) });
      }
      up = this.accounts.get(up)?.referrer;
    }
  }

  private record(address: string, e: PointsEntry) {
    let l = this.ledgers.get(address);
    if (!l) this.ledgers.set(address, (l = { carry: { entries: 0, mining: 0, referral: 0 }, entries: [] }));
    l.entries.push(e);
    if (l.entries.length > LEDGER_MAX) {
      for (const old of l.entries.splice(0, l.entries.length - LEDGER_MAX)) {
        l.carry.entries++;
        if (old.kind === 'mining') l.carry.mining += old.points;
        else if (old.kind === 'referral') l.carry.referral += old.points;
      }
    }
  }

  /** Points ledger for an account (newest first), with the carry for trimmed older entries. */
  pointsLedger(address: string, limit = LEDGER_MAX): { carry: LedgerCarry; total: number; entries: PointsEntry[] } {
    const l = this.ledgers.get(address);
    if (!l) return { carry: { entries: 0, mining: 0, referral: 0 }, total: 0, entries: [] };
    return { carry: { ...l.carry }, total: l.carry.entries + l.entries.length, entries: l.entries.slice(-limit).reverse() };
  }

  /** Re-adds the ledger independently of the running totals, so a page can show the two agree. */
  verifyPoints(address: string) {
    const l = this.ledgers.get(address);
    const m = this.miners.get(address);
    let mining = l?.carry.mining ?? 0;
    let referral = l?.carry.referral ?? 0;
    for (const e of l?.entries ?? []) {
      if (e.kind === 'mining') {
        // Each entry must also be internally consistent with the published formula.
        const base = PARAMS.pointsPerDifficulty * e.difficulty;
        const bonus = Math.min(PARAMS.streakBonusMax, PARAMS.streakBonus * (e.streak - 1));
        if (e.base !== base || e.streakBonus !== bonus || e.points !== Math.min(base + bonus, e.capRoom)) return { ok: false, mining, referral, problem: `round ${e.round}: entry does not match the formula` };
        mining += e.points;
      } else if (e.kind === 'referral') {
        const h = e.carryIn + e.sourcePoints * e.percent;
        if (e.percent !== PARAMS.referralPercents[e.layer - 1] || e.raw !== Math.floor(h / 100) || e.carryOut !== h % 100 || e.points !== Math.min(e.raw, e.capRoom)) return { ok: false, mining, referral, problem: `round ${e.round}: referral entry does not match the formula` };
        referral += e.points;
      }
    }
    const ok = mining === (m?.miningPoints ?? 0) && referral === (m?.referralPoints ?? 0) && mining + referral === (m?.points ?? 0);
    return { ok, mining, referral, problem: ok ? null : 'ledger total differs from the account total' };
  }

  /** Who referred `address`, up to 3 layers. */
  upline(address: string): string[] {
    const out: string[] = [];
    let up = this.accounts.get(address)?.referrer;
    while (up && out.length < PARAMS.referralPercents.length) {
      out.push(up);
      up = this.accounts.get(up)?.referrer;
    }
    return out;
  }

  /** Everyone below `address`, by layer (1..3), with their activation status. */
  downline(address: string, perLayerLimit = 200) {
    const from = this.referralFrom.get(address);
    const layers: { layer: number; percent: number; count: number; earning: number; waiting: number; notStarted: number; members: any[] }[] = [];
    let frontier = [address];
    for (let layer = 1; layer <= PARAMS.referralPercents.length; layer++) {
      const next: string[] = [];
      for (const a of frontier) next.push(...(this.referees.get(a) ?? []));
      const members = next.map((addr) => {
        const m = this.miners.get(addr);
        const solves = m?.solves ?? 0;
        const status: ReferralStatus = m?.activated ? 'earning' : solves > 0 ? 'waiting' : 'not_started';
        return {
          address: addr, name: this.primaryName(addr), layer, status,
          referredBy: this.accounts.get(addr)?.referrer ?? null,
          solves, solveDays: m?.solveDays ?? 0, miningPoints: m?.miningPoints ?? 0,
          solvesNeeded: Math.max(0, PARAMS.referralActivationSolves - solves),
          daysNeeded: Math.max(0, PARAMS.referralActivationDays - (m?.solveDays ?? 0)),
          pointsToYou: from?.get(addr) ?? 0,
          lastSolveTs: m?.lastSolveTs ?? 0,
        };
      });
      const order: Record<ReferralStatus, number> = { earning: 0, waiting: 1, not_started: 2 };
      members.sort((a, b) => order[a.status] - order[b.status] || b.pointsToYou - a.pointsToYou || b.solves - a.solves);
      layers.push({
        layer, percent: PARAMS.referralPercents[layer - 1], count: members.length,
        earning: members.filter((x) => x.status === 'earning').length,
        waiting: members.filter((x) => x.status === 'waiting').length,
        notStarted: members.filter((x) => x.status === 'not_started').length,
        members: members.slice(0, perLayerLimit),
      });
      frontier = next;
    }
    return layers;
  }

  /** A streak only counts while it can still continue: no more than streakMaxGapRounds rounds since the last correct answer. */
  currentStreak(m: MinerStats): number {
    const open = Chain.commitRound(this.height + 1);
    return m.streak > 0 && m.lastSolvedRound !== null && open - m.lastSolvedRound <= PARAMS.streakMaxGapRounds ? m.streak : 0;
  }

  /** Everything the points page needs for one account, as of `now`. */
  pointsReport(address: string, now = Date.now()) {
    const m = this.miners.get(address);
    const day = Math.floor(now / DAY_MS);
    const continues = !!m && this.currentStreak(m) > 0;
    const nextStreak = continues ? m!.streak + 1 : 1;
    const nextBonus = Math.min(PARAMS.streakBonusMax, PARAMS.streakBonus * (nextStreak - 1));
    const miningToday = m && m.pointsDay === day ? m.pointsToday : 0;
    const referralToday = m && m.referralDay === day ? m.referralToday : 0;
    const active = !!m && m.lastSolveTs > 0 && now - m.lastSolveTs <= PARAMS.referrerActiveWindowMs;
    const ranked = [...this.miners.values()].filter((x) => x.points > 0).sort((a, b) => b.points - a.points || b.solves - a.solves);
    const rank = m && m.points > 0 ? ranked.indexOf(m) + 1 : null;
    const ledger = this.pointsLedger(address);
    const missed = ledger.entries.filter((e) => e.kind === 'referral_missed').reduce((s, e) => s + (e.kind === 'referral_missed' ? e.wouldHaveEarned : 0), 0);
    return {
      address,
      name: this.primaryName(address),
      known: this.accounts.has(address) || !!m,
      totals: { points: m?.points ?? 0, miningPoints: m?.miningPoints ?? 0, referralPoints: m?.referralPoints ?? 0, rank, rankedMiners: ranked.length },
      mining: {
        solves: m?.solves ?? 0, attempts: m?.attempts ?? 0, accuracy: m?.attempts ? m.solves / m.attempts : null,
        streak: continues ? m!.streak : 0, bestStreak: m?.bestStreak ?? 0, lastSolvedRound: m?.lastSolvedRound ?? null,
        lastSolveTs: m?.lastSolveTs || null, solveDays: m?.solveDays ?? 0, genesisMiner: m?.genesisMiner ?? false, lastAgent: m?.lastAgent ?? null,
        nextSolve: { streak: nextStreak, streakBonus: nextBonus, byDifficulty: [1, 2, 3].map((d) => PARAMS.pointsPerDifficulty * d + nextBonus) },
      },
      today: {
        day: new Date(day * DAY_MS).toISOString().slice(0, 10),
        resetsAt: (day + 1) * DAY_MS,
        miningPoints: miningToday, miningCap: PARAMS.dailyPointsCap,
        referralPoints: referralToday, referralCap: PARAMS.referralDailyCap,
      },
      activation: {
        activated: m?.activated ?? false,
        solves: m?.solves ?? 0, solvesNeeded: PARAMS.referralActivationSolves,
        days: m?.solveDays ?? 0, daysNeeded: PARAMS.referralActivationDays,
      },
      referrer: {
        canEarn: active,
        activeUntil: active ? m!.lastSolveTs + PARAMS.referrerActiveWindowMs : null,
        directReferrals: m?.directReferrals ?? 0,
        missedWhileInactive: missed,
      },
      upline: this.upline(address).map((a, i) => ({ layer: i + 1, address: a, name: this.primaryName(a) })),
      canSetReferrer: !this.accounts.get(address)?.referrer && (m?.solves ?? 0) === 0,
      downline: this.downline(address),
      ledger: { ...ledger, entries: ledger.entries.map((e) => (e.kind === 'mining' ? e : { ...e, fromName: this.primaryName(e.from) })) },
      check: this.verifyPoints(address),
      rules: {
        pointsPerDifficulty: PARAMS.pointsPerDifficulty, streakBonus: PARAMS.streakBonus, streakBonusMax: PARAMS.streakBonusMax,
        streakMaxGapRounds: PARAMS.streakMaxGapRounds, dailyPointsCap: PARAMS.dailyPointsCap,
        referralPercents: PARAMS.referralPercents, referralDailyCap: PARAMS.referralDailyCap,
        referralActivationSolves: PARAMS.referralActivationSolves, referralActivationDays: PARAMS.referralActivationDays,
        referrerActiveDays: PARAMS.referrerActiveWindowMs / DAY_MS, genesisMinerSlots: PARAMS.genesisMinerSlots, minMiningStake: PARAMS.minMiningStakeUnits / 10 ** PARAMS.decimals,
      },
    };
  }

  private minerStats(address: string): MinerStats {
    let m = this.miners.get(address);
    if (!m) {
      m = {
        address, solves: 0, attempts: 0, points: 0, miningPoints: 0, referralPoints: 0, streak: 0, bestStreak: 0,
        lastSolvedRound: null, lastSolveTs: 0, solveDays: 0, lastSolveDay: -1, pointsDay: -1, pointsToday: 0,
        referralDay: -1, referralToday: 0, directReferrals: 0, activated: false, lastAgent: 'unknown agent',
        genesisMiner: false, firstSolveRound: null, lastActiveHeight: 0,
      };
      this.miners.set(address, m);
    }
    return m;
  }

  private agentStats(agent: string) {
    let a = this.agents.get(agent);
    if (!a) {
      a = { agent, solves: 0, attempts: 0, miners: 0, minerSet: new Set() };
      this.agents.set(agent, a);
    }
    return a;
  }

  /** Commits to balances, nonces, referrers, root keys, registered keys and names. */
  stateRoot(): string {
    const entries = [...this.accounts.entries()]
      .filter(([, a]) => a.balance !== 0 || a.nonce !== 0 || a.keys.size > 0 || a.referrer || a.names.length)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([addr, a]) => [addr, a.balance, a.nonce, a.referrer ?? null, a.rootKey ?? null, [...a.keys.values()].sort((x, y) => (x.address < y.address ? -1 : 1)), a.names]);
    return sha3Hex(canonicalJson(entries));
  }

  // ---------- blocks ----------

  produceBlock(validator: KeyPair, timestamp = Date.now()): Block {
    timestamp = Math.max(timestamp, this.tipTimestamp + 1);
    const height = this.height + 1;
    const included: Tx[] = [];
    const skippedSenders = new Set<string>();
    for (const tx of this.mempool) {
      if (included.length >= PARAMS.maxTxPerBlock) break;
      if (skippedSenders.has(tx.from)) continue;
      if (this.processTx(tx, height, timestamp, true, this.verified.has(tx)) === null) included.push(tx);
      else skippedSenders.add(tx.from);
    }
    const includedSet = new Set(included);
    this.setMempool(this.mempool.filter((t) => !includedSet.has(t) && !skippedSenders.has(t.from)));
    this.settleIfDue(height, timestamp);
    const header = { height, prevHash: this.tipHash, timestamp, proposer: validator.address, txRoot: computeTxRoot(included), stateRoot: this.stateRoot() };
    const bytes = headerBytes(header);
    const block: Block = { ...header, txs: included, hash: sha3Hex(bytes), signature: sign(validator.alg, validator.secretKey, bytes) };
    this.commitBlock(block);
    return block;
  }

  /** Apply a block from the validator (followers, and replay at start-up). All or nothing: if any
   *  check fails, state is restored exactly as it was. Replay passes atomic=false for speed, because a
   *  failure there stops the node anyway. */
  applyBlock(block: Block, now = Date.now(), opts: { atomic?: boolean } = {}): void {
    const height = this.height + 1;
    if (block.height !== height) throw new Error(`expected height ${height}, got ${block.height}`);
    if (block.prevHash !== this.tipHash) throw new Error('prevHash mismatch');
    if (block.timestamp <= this.tipTimestamp) throw new Error('block timestamp must increase');
    if (block.timestamp > now + PARAMS.maxClockDriftMs) throw new Error('block timestamp is in the future');
    const v = this.genesis.validators.find((x) => x.address === block.proposer);
    if (!v) throw new Error('unknown proposer');
    const bytes = headerBytes(block);
    if (sha3Hex(bytes) !== block.hash) throw new Error('bad block hash');
    if (!verify(v.alg, v.publicKey, bytes, block.signature)) throw new Error('bad block signature');
    if (computeTxRoot(block.txs) !== block.txRoot) throw new Error('bad txRoot');
    const snap = opts.atomic === false ? null : this.snapshot();
    try {
      for (const tx of block.txs) {
        const err = this.processTx(tx, height, block.timestamp, true);
        if (err) throw new Error(`invalid tx in block ${height}: ${err}`);
      }
      this.settleIfDue(height, block.timestamp);
      if (this.stateRoot() !== block.stateRoot) throw new Error(`stateRoot mismatch at ${height}`);
    } catch (e) {
      if (snap) this.restore(snap);
      throw e;
    }
    const included = new Set(block.txs.map(hashOf));
    if (this.mempool.length) this.setMempool(this.mempool.filter((t) => !included.has(hashOf(t))));
    this.commitBlock(block);
  }

  /** Copy of everything a block can change, for all-or-nothing block application. */
  private snapshot() {
    return structuredClone({
      accounts: this.accounts, commits: this.commits, reveals: this.reveals, rounds: this.rounds, miners: this.miners,
      agents: this.agents, accountTxs: this.accountTxs, names: this.names, ledgers: this.ledgers, referees: this.referees,
      referralFrom: this.referralFrom, referralCarry: this.referralCarry, burnedUnits: this.burnedUnits,
    });
  }

  private restore(s: ReturnType<Chain['snapshot']>) {
    const put = <K, V>(target: Map<K, V>, from: Map<K, V>) => {
      target.clear();
      for (const [k, v] of from) target.set(k, v);
    };
    put(this.accounts, s.accounts); put(this.commits, s.commits); put(this.reveals, s.reveals); put(this.rounds, s.rounds);
    put(this.miners, s.miners); put(this.agents, s.agents); put(this.accountTxs, s.accountTxs); put(this.names, s.names);
    put(this.ledgers, s.ledgers); put(this.referees, s.referees); put(this.referralFrom, s.referralFrom); put(this.referralCarry, s.referralCarry);
    this.burnedUnits = s.burnedUnits;
  }

  private commitBlock(block: Block): void {
    block.txs.forEach((tx, index) => this.txIndex.set(hashOf(tx), { height: block.height, index }));
    this.blocks.push(block);
    this.hashes.push(block.hash);
  }

  getBlock(height: number): Block | undefined {
    return this.blocks[height - 1];
  }

  getTx(hash: string): { tx: Tx; height: number; timestamp: number } | null {
    const loc = this.txIndex.get(hash);
    if (!loc) return null;
    const b = this.blocks[loc.height - 1];
    return { tx: b.txs[loc.index], height: loc.height, timestamp: b.timestamp };
  }

  liveMiners(rounds = 3) {
    const since = this.height - rounds * PARAMS.roundBlocks;
    return [...this.miners.values()].filter((m) => m.lastActiveHeight > since).sort((a, b) => b.lastActiveHeight - a.lastActiveHeight).map((m) => ({ ...m, name: this.primaryName(m.address) }));
  }

  leaderboard() {
    const agents = [...this.agents.values()]
      .map(({ minerSet: _m, ...a }) => ({ ...a, solveRate: a.attempts ? a.solves / a.attempts : 0 }))
      .sort((a, b) => b.solves - a.solves || b.solveRate - a.solveRate);
    const withName = (m: MinerStats) => ({ ...m, streak: this.currentStreak(m), name: this.primaryName(m.address) });
    const miners = [...this.miners.values()].sort((a, b) => b.points - a.points || b.solves - a.solves).slice(0, 100).map(withName);
    const referrers = [...this.miners.values()].filter((m) => m.directReferrals > 0).sort((a, b) => b.referralPoints - a.referralPoints || b.directReferrals - a.directReferrals).slice(0, 50).map(withName);
    return { agents, miners, referrers };
  }

  supplyUnits(): number {
    let s = 0;
    for (const a of this.accounts.values()) s += a.balance;
    return s;
  }
}

export function isValidAddress(a: unknown): a is string {
  return isAddress(a);
}
