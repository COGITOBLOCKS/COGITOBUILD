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
  return sha3Hex(txs.map(txHash).join(''));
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
  burnedUnits = 0;
  mempool: Tx[] = [];

  constructor(genesis: Genesis) {
    if (genesis.chainId !== PARAMS.chainId) throw new Error(`genesis chainId ${genesis.chainId} != ${PARAMS.chainId}`);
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
    const pending = this.mempool.filter((t) => t.from === address).length;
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
  private processTx(tx: Tx, height: number, timestamp: number, apply: boolean): string | null {
    const err = checkTxStateless(tx);
    if (err) return err;
    if (tx.genesis !== this.genesisHash) return GENESIS_MISMATCH;
    const sigErr = this.checkSignature(tx);
    if (sigErr) return sigErr;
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
      this.commits.get(p.round)!.set(tx.from, { commitment: p.commitment, agent: p.agent, height, txHash: hash });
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
  submitTx(tx: Tx): { ok: true; hash: string } | { ok: false; error: string } {
    const hash = txHash(tx);
    if (this.txIndex.has(hash) || this.mempool.some((t) => txHash(t) === hash)) return { ok: false, error: 'duplicate tx' };
    const err = checkTxStateless(tx);
    if (err) return { ok: false, error: err };
    if (tx.genesis !== this.genesisHash) return { ok: false, error: GENESIS_MISMATCH };
    const sigErr = this.checkSignature(tx);
    if (sigErr) return { ok: false, error: sigErr };
    const pendingFromSender = this.mempool.filter((t) => t.from === tx.from);
    if (pendingFromSender.length >= PARAMS.maxPendingPerAccount) return { ok: false, error: 'too many pending txs from this account' };
    const acct = this.getAccount(tx.from);
    if (tx.nonce !== acct.pendingNonce) return { ok: false, error: `bad nonce: expected ${acct.pendingNonce}` };
    const now = Math.max(Date.now(), this.tipTimestamp + 1);
    if (pendingFromSender.length === 0) {
      const e = this.processTx(tx, this.height + 1, now, false);
      if (e) return { ok: false, error: e };
    } else {
      const auth = this.authorize(tx, now);
      if (typeof auth === 'string') return { ok: false, error: auth };
      if (tx.payload.type === 'transfer') {
        const spent = pendingFromSender.reduce((s, t) => s + (t.payload.type === 'transfer' ? t.payload.amount : 0), 0);
        if (acct.balance - spent < tx.payload.amount) return { ok: false, error: 'insufficient balance' };
      }
    }
    this.mempool.push(tx);
    return { ok: true, hash };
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
      const raw = PARAMS.pointsPerDifficulty * pz.difficulty + Math.min(PARAMS.streakBonusMax, PARAMS.streakBonus * (m.streak - 1));
      const earned = Math.max(0, Math.min(raw, PARAMS.dailyPointsCap - m.pointsToday));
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
    for (const s of solvers) if (s.points > 0 && this.miners.get(s.address)!.activated) this.payReferrals(s.address, s.points, timestamp, day);
    // A wrong reveal breaks the streak.
    for (const [addr, r] of reveals) if (!r.correct) this.minerStats(addr).streak = 0;

    this.rounds.set(round, { round, puzzleKind: pz.kind, difficulty: pz.difficulty, commits: commits.size, reveals: reveals.size, solvers, rewardEachUnits: rewardEach, settledAtHeight: height });
    this.commits.delete(round);
    this.reveals.delete(round);
  }

  /** Referral points come from a separate pool; the referee's own points are never reduced. */
  private payReferrals(referee: string, earned: number, timestamp: number, day: number) {
    let up = this.accounts.get(referee)?.referrer;
    for (let level = 0; level < PARAMS.referralPercents.length && up; level++) {
      const r = this.minerStats(up);
      const active = r.lastSolveTs > 0 && timestamp - r.lastSolveTs <= PARAMS.referrerActiveWindowMs;
      if (active) {
        if (r.referralDay !== day) {
          r.referralDay = day;
          r.referralToday = 0;
        }
        const amt = Math.min(Math.floor((earned * PARAMS.referralPercents[level]) / 100), PARAMS.referralDailyCap - r.referralToday);
        if (amt > 0) {
          r.referralToday += amt;
          r.referralPoints += amt;
          r.points += amt;
        }
      }
      up = this.accounts.get(up)?.referrer;
    }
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
      if (this.processTx(tx, height, timestamp, true) === null) included.push(tx);
      else skippedSenders.add(tx.from);
    }
    const includedHashes = new Set(included.map(txHash));
    this.mempool = this.mempool.filter((t) => !includedHashes.has(txHash(t)) && !skippedSenders.has(t.from));
    this.settleIfDue(height, timestamp);
    const header = { height, prevHash: this.tipHash, timestamp, proposer: validator.address, txRoot: computeTxRoot(included), stateRoot: this.stateRoot() };
    const bytes = headerBytes(header);
    const block: Block = { ...header, txs: included, hash: sha3Hex(bytes), signature: sign(validator.alg, validator.secretKey, bytes) };
    this.commitBlock(block);
    return block;
  }

  applyBlock(block: Block, now = Date.now()): void {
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
    for (const tx of block.txs) {
      const err = this.processTx(tx, height, block.timestamp, true);
      if (err) throw new Error(`invalid tx in block ${height}: ${err}`);
    }
    this.settleIfDue(height, block.timestamp);
    if (this.stateRoot() !== block.stateRoot) throw new Error(`stateRoot mismatch at ${height}`);
    const included = new Set(block.txs.map(txHash));
    this.mempool = this.mempool.filter((t) => !included.has(txHash(t)));
    this.commitBlock(block);
  }

  private commitBlock(block: Block): void {
    block.txs.forEach((tx, index) => this.txIndex.set(txHash(tx), { height: block.height, index }));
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
    const withName = <T extends { address: string }>(m: T) => ({ ...m, name: this.primaryName(m.address) });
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
