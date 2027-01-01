// The Cogita state machine: blocks, accounts and keys, mining rounds, settlement,
// Season 1 points and referrals.
//
// Mining ("Proof of Thought") works in rounds of blocks (how many: see schedule.ts):
//   round k puzzle  = generated from the hash of block k*R (nobody knows it earlier)
//   commit window   = blocks k*R+1 .. (k+1)*R        miners post SHA3(answer|account|salt)
//   reveal window   = blocks (k+1)*R+1 .. (k+2)*R    miners reveal answer + salt
//   settlement      = end of block (k+2)*R: the round reward is split equally
//                     between every account whose revealed answer is correct.
//
// Accounts and keys: an account's address is its root key's address. The root key can
// register device keys (send, with an optional daily limit) and mining keys (commit/reveal
// only, optional expiry). Rewards always go to the account, never to the key.

import { MemoryBlocks, type BlockStore } from './block-store.ts';
import { NOT_SCHEDULED, PARAMS } from './params.ts';
import { commitRoundAt, heartbeatMaxAgeBlocks, maxTxPerBlock, roundBlocks, roundRewardUnits, seedHeight, settledRoundAt, upgraded, falconAllowed, answersBatched, answerSignaturesExpired, signaturesAggregated, commitFeeUnits, joinedCommitFeeUnits, feesCharged, proofVersion, privacyOn } from './schedule.ts';
import { addressFromPublicKey, bytesToHex, canonicalJson, hexToBytes, isAddress, sha3Hex, sign, utf8ToBytes, verify, type KeyPair, type MlDsaAlg, type SigAlg, PUBLIC_KEY_BYTES, SIG_BYTES } from './crypto.ts';
import { checkTxStateless, verifyTxSignature, makeCommitment, namePriceUnits, normalizeAnswer, nextCommitProblem, signerAddress, signingBytes, txFormProblem, txHash, answerId, isAnswer, SIGNATURE_GONE, SIGNATURE_AGGREGATED, txBodyId, txFeeBytes, txFeeUnits, type AgentInfo, type Tx } from './tx.ts';
import { blockHistoryBytes, buildEpoch, epochCarriedBy, epochOf, keptFraction, pledgeProblem, storageOn, storageProofProblem, type EpochHistory } from './history.ts';
import { getPrivacyBackend, withdrawalBinding } from './private.ts';
import { getAggregator, MAX_RECORDS, MAX_TOTAL_MESSAGE_BYTES, padded, paddedMessageBytes, type AggregateRecord } from './aggregate.ts';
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
  /** Hex Dovetail proof for the transactions whose signature is "@" and their hash (PARAMS.dovetail). Not in the header:
   *  txRoot already covers what each of them says, and the proof only shows that they were signed. */
  sigProof?: string;
  /** Which Dovetail made sigProof (PARAMS.dovetail.versions). It must be the version of the block's height. */
  sigProofVersion?: number;
  /** The first block after an epoch of the history store (PARAMS.storage): that epoch's pieces root. In the header. */
  history?: EpochHistory;
}

/** Does this transaction's signature live in its block's Dovetail proof? */
export const isAggregated = (tx: Tx): boolean => typeof tx?.signature === 'string' && SIGNATURE_AGGREGATED.test(tx.signature);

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
  /** Cogita names owned, in claim order; the first is the primary name. */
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

/** A transaction's hash, also for one whose signature a store replaced by "#" and its hash (see rememberTxHash). */
export const txHashOf = (tx: Tx): string => hashOf(tx);

/** For a store that keeps the hash of a transaction in place of its signature. Only for blocks that were
 *  checked in full before they were saved. For a block from outside, only if txRoot is compared afterwards. */
export function rememberTxHash(tx: Tx, hash: string): void {
  hashCache.set(tx, hash);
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
  /** Staking, validator and commission points (v0.6). Included in `points`. */
  stakingPoints: number;
  /** One-time quest points. Included in `points`. */
  questPoints: number;
  /** Quests whose event happened (awarded once the account has PARAMS.questMinSolves correct answers). */
  questFlags: string[];
  /** Quests already awarded. */
  quests: string[];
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
    }
  | {
      /** Daily staking credit for one stake: personal (validator null) or a delegation. */
      kind: 'staking';
      day: string; height: number; ts: number;
      validator: string | null;
      stakedUnits: number;
      /** the part of this stake backed by coins you earned by mining */
      eligibleUnits: number;
      /** floor(eligible COGITA ÷ 100) × stakingPointsPer100 */
      base: number;
      /** +10% per full week held, up to +50% */
      loyaltyPercent: number;
      /** floor(base × (100 + loyaltyPercent) ÷ 100); 0 when the validator's uptime was too low */
      raw: number;
      /** the validator's uptime that day, in percent (delegations only) */
      uptimePercent: number | null;
      capRoom: number;
      points: number;
    }
  | { kind: 'validator'; day: string; height: number; ts: number; uptimePercent: number; points: number }
  | { kind: 'commission'; day: string; height: number; ts: number; from: string; percent: number; sourcePoints: number; points: number }
  | { kind: 'quest'; height: number; ts: number; quest: string; points: number };

/** Older ledger entries are folded into this so totals still add up when the list is trimmed. */
export interface LedgerCarry {
  entries: number;
  mining: number;
  referral: number;
  staking: number;
  quest: number;
}

export interface ValidatorRecord {
  address: string;
  moniker: string;
  website?: string;
  bondUnits: number;
  registeredAtHeight: number;
  status: 'active' | 'exited';
  exitedAtHeight?: number;
  /** Set when the chain removed it for silence. It may register again; one that left by itself may not. */
  removed?: true;
}

interface StakeRecord {
  units: number;
  /** timestamp the stake was first opened (loyalty bonus); reset when it falls to 0 */
  since: number;
}

interface UnbondingRecord {
  owner: string;
  units: number;
  releaseAt: number;
  /** what is unlocking: personal stake, a delegation (validator address) or a validator bond */
  source: 'stake' | 'bond' | string;
}

export type ReferralStatus = 'earning' | 'waiting' | 'not_started';

const LEDGER_MAX = 1_000;
const DAY_MS = 86_400_000;
export const GENESIS_MISMATCH = 'transaction was signed for a different Cogita chain (genesis mismatch): an old testnet or another network';

/** UTC day as YYYY-MM-DD. */
function dayKey(ts: number): string {
  return new Date(Math.floor(ts / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
}

export function agentLabel(agent?: AgentInfo): string {
  const model = agent?.model?.trim();
  const client = agent?.client?.trim();
  if (model && client) return `${model} (via ${client})`;
  return model || client || 'unknown agent';
}

export function genesisHash(g: Genesis): string {
  return sha3Hex(`COGITO_GENESIS_V1|${canonicalJson(g)}`);
}

const falconProblem = (tx: Tx, height: number): string | null =>
  (tx.alg === 'FALCON-1024' || (tx.payload.type === 'key_add' && tx.payload.alg === 'FALCON-1024')) && !falconAllowed(height)
    ? height > PARAMS.falcon.fromHeight ? 'Falcon mining keys are switched off again: use an ML-DSA-87 key' : 'Falcon mining keys are not switched on yet'
    : null;

export function headerBytes(b: Omit<Block, 'hash' | 'signature' | 'txs'>): Uint8Array {
  const { height, prevHash, timestamp, proposer, txRoot, stateRoot, history } = b;
  // `history` is there only on the history store's epoch blocks; without it the bytes are exactly as before.
  return utf8ToBytes(`COGITO_BLOCK_V1|${canonicalJson({ height, prevHash, timestamp, proposer, txRoot, stateRoot, history })}`);
}

/** One signature to check, and everything needed to do it on another thread. */
export interface SignatureJob {
  tx: Tx;
  alg: MlDsaAlg;
  publicKey: Uint8Array;
  publicKeyHex: string;
  msg: Uint8Array;
  sig: Uint8Array;
}

/** Covers every transaction in order. With batched answers, an answer counts twice: without its signature and with it. */
export function computeTxRoot(txs: Tx[], height = 0): string {
  // From the Dovetail height every transaction counts twice: without its signature, and its hash. So the root is the same
  // whether a signature is in the block, in its proof, or deleted, and a transaction without one can still not be altered.
  if (height > PARAMS.dovetail.fromHeight) return sha3Hex(`COGITO_TXROOT_V3|${txs.map((t) => txBodyId(t) + hashOf(t)).join('|')}`);
  if (!answersBatched(height)) return sha3Hex(txs.map(hashOf).join(''));
  return sha3Hex(`COGITO_TXROOT_V2|${txs.map((t) => (isAnswer(t) ? answerId(t) + hashOf(t) : hashOf(t))).join('|')}`);
}

/** Has block `height` more transactions than it may, of either kind? */
function tooMany(txs: Tx[], height: number): string | null {
  if (feesCharged(height) && txs.reduce((n, t) => n + txFeeBytes(t), 0) > PARAMS.fees.maxBlockBytes) return `more than ${PARAMS.fees.maxBlockBytes} bytes of transactions`;
  const answers = answersBatched(height) ? txs.filter(isAnswer).length : 0;
  if (upgraded(height) && txs.length - answers > maxTxPerBlock(height)) return `more than ${maxTxPerBlock(height)} transactions`;
  return answers > PARAMS.batching.maxAnswersPerBlock ? `more than ${PARAMS.batching.maxAnswersPerBlock} mining answers` : null;
}

export class Chain {
  readonly genesis: Genesis;
  private readonly store: BlockStore;
  /** The newest block (undefined before block 1). Older ones are in the store. */
  tip: Block | undefined;
  /** A block this validator built but could not save yet. It is not part of the chain until it is saved. */
  private unsaved: Block | null = null;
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
  /** Hash of each account that has not changed since it was hashed. account() drops the entry, because every
   *  change goes through it; restore() puts new objects in place, which have no entry. */
  private accountHashes = new WeakMap<Account, string>();
  // ---- staking, validators and teams (consensus state, in stateRoot once any exists) ----
  /** account → personal stake */
  private selfStakes = new Map<string, StakeRecord>();
  /** delegator → validator → delegation */
  private delegations = new Map<string, Map<string, StakeRecord>>();
  readonly validators = new Map<string, ValidatorRecord>();
  private unbonding: UnbondingRecord[] = [];
  /** team → founder, members (join order) */
  readonly teams = new Map<string, { founder: string; members: string[]; createdAtHeight: number }>();
  private memberTeam = new Map<string, string>();
  // ---- derived (not consensus) ----
  /** validator → heartbeat history */
  private heartbeats = new Map<string, { last: number; lastHeight: number; total: number; days: Record<string, number> }>();
  /** account → COGITA received as round rewards (only mined coins count for staking points) */
  private minedUnits = new Map<string, number>();
  /** account|key → COGITA a limited device key staked or burned today. Transfers are counted in its key record. */
  private otherSpending = new Map<string, { day: number; units: number }>();
  /** UTC day of the last staking credit run (-1 = not started) */
  private stakeDay = -1;
  /** Pending transactions in arrival order. Read-only outside this class: change it only through
   *  addPending() / setMempool(), which keep the hash index and per-sender counts in step. */
  mempool: Tx[] = [];
  private mempoolIndex = new Map<string, Tx>();
  private pendingBySender = new Map<string, Tx[]>();
  /** Transactions whose signature was verified at mempool admission (no need to verify again when building a block). */
  private verified = new WeakSet<Tx>();
  /** Signatures found valid ahead of time, on other threads, and the public key each was checked with. */
  private readonly checkedWith = new WeakMap<Tx, string>();
  /** The original signatures of the transactions this validator folded into its recent blocks' proofs, by height. */
  private readonly folded = new Map<number, { hash: string; signature: string }[]>();
  /** History store (PARAMS.storage): every epoch whose root a header carries, oldest first, and the height that carried it. */
  readonly epochs: (EpochHistory & { carriedAt: number })[] = [];
  /** The blocks of epochs whose root is not carried yet, as the history keeps them. */
  private readonly epochBlocks = new Map<number, Uint8Array[]>();
  /** Storage proofs per account: the last one's height, how many, and what they were paid. */
  private storageProofs = new Map<string, { lastHeight: number; count: number; paidUnits: number; pledge?: number }>();
  /** Private pools (PARAMS.privacy), by pool number: their deposits in order, the roots of their tree after each block that
   *  added some (with how many leaves each covers), and how many withdrawals they paid. */
  private privatePools = new Map<number, { leaves: string[]; roots: { root: string; height: number; leaves: number }[]; withdrawn: number }>();
  /** Spent nullifiers, with the height that spent each. */
  private nullifiers = new Map<string, number>();
  /** Withdrawals whose proof this node already found valid, and the binding it was checked with. */
  private readonly proofChecked = new WeakMap<Tx, string>();

  constructor(genesis: Genesis, store: BlockStore = new MemoryBlocks()) {
    if (genesis.chainId !== PARAMS.chainId) throw new Error(`genesis chainId ${genesis.chainId} != ${PARAMS.chainId}`);
    // There is no voting or fork choice yet, so two validators could each build a different chain.
    if (genesis.validators.length !== 1) throw new Error('this version supports exactly one validator (multi-validator consensus is not implemented yet)');
    this.genesis = genesis;
    this.store = store;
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
    return this.tip?.timestamp ?? this.genesis.timestamp;
  }

  /** Every block, oldest first. Only for a chain kept in memory (tests and small tools). */
  get blocks(): readonly Block[] {
    if (!(this.store instanceof MemoryBlocks)) throw new Error('blocks are not kept in memory: read them from the store');
    return this.store.list;
  }

  /** Set while a built block is waiting to be saved: no new blocks are made and no transactions accepted. */
  get waitingToSave(): boolean {
    return this.unsaved !== null;
  }

  private account(address: string): Account {
    let a = this.accounts.get(address);
    if (a) this.accountHashes.delete(a);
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
    return commitRoundAt(height);
  }

  /** Round whose reveal window contains block `height` (-1 if none). */
  static revealRound(height: number): number {
    return Chain.commitRound(height) - 1;
  }

  puzzleSeed(round: number): string | null {
    const h = seedHeight(round);
    return h <= this.height ? this.hashes[h] : null;
  }

  puzzle(round: number): Puzzle | null {
    const seed = this.puzzleSeed(round);
    return seed ? generatePuzzle(seed, round) : null;
  }

  miningStatus() {
    const next = this.height + 1;
    const commitRound = Chain.commitRound(next);
    const revealRound = Chain.revealRound(next);
    const commitClosesAfterHeight = seedHeight(commitRound + 1);
    return {
      nextHeight: next,
      commitRound,
      commitClosesAfterHeight,
      blocksLeftToCommit: commitClosesAfterHeight - this.height,
      revealRound: revealRound >= 0 ? revealRound : null,
      revealClosesAfterHeight: revealRound >= 0 ? seedHeight(revealRound + 2) : null,
      /** A reveal may also seal the answer for the open round (`next`). */
      revealCanSealNext: upgraded(next),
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

  /**
   * The signatures in blocks that are about to be applied, so that other threads can check them first (see
   * src/node/signature-workers.ts). Only a head start: a signature that is left out, or that is not reported
   * back with noteChecked, is checked by applyBlock as always.
   */
  signaturesIn(blocks: Block[]): SignatureJob[] {
    const jobs: SignatureJob[] = [];
    const added = new Map<string, string>(); // keys that these same blocks register
    for (const tx of blocks.flatMap((b) => b.txs)) {
      try {
        const p = tx.payload;
        if (p.type === 'key_add') added.set(addressFromPublicKey(p.publicKey, p.alg), p.publicKey);
        if (tx.publicKey !== undefined) added.set(tx.from, tx.publicKey);
        if (tx.alg === 'FALCON-1024' || SIGNATURE_GONE.test(tx.signature)) continue;
        const signer = tx.signer ?? tx.from;
        const acct = this.accounts.get(tx.from);
        const publicKey = tx.publicKey ?? (signer === tx.from ? acct?.rootKey : acct?.keys.get(signer))?.publicKey ?? added.get(signer);
        // The other threads may use OpenSSL, which ignores bytes after a key: applyBlock refuses those.
        if (publicKey?.length === 2 * PUBLIC_KEY_BYTES[tx.alg] && tx.signature.length === 2 * SIG_BYTES[tx.alg]) jobs.push({ tx, alg: tx.alg, publicKey: hexToBytes(publicKey), msg: signingBytes(tx), sig: hexToBytes(tx.signature), publicKeyHex: publicKey });
      } catch {
        // Malformed: applyBlock says why.
      }
    }
    return jobs;
  }

  /** This signature is valid for this public key. It counts only if that turns out to be the right key. */
  noteChecked(job: SignatureJob): void {
    this.checkedWith.set(job.tx, job.publicKeyHex);
  }

  /** The public key that must have signed `tx`, as the chain stands now (undefined: no such key). */
  private signingKey(tx: Tx): string | undefined {
    if (tx.publicKey !== undefined) return tx.publicKey;
    const signer = tx.signer ?? tx.from;
    const acct = this.accounts.get(tx.from);
    return (signer === tx.from ? acct?.rootKey : acct?.keys.get(signer))?.publicKey;
  }

  /** Signature check for txs that leave out their public key: verify against the key stored on-chain. */
  private checkSignature(tx: Tx): string | null {
    if (tx.publicKey !== undefined) return null; // already verified by checkTxStateless
    const signer = tx.signer ?? tx.from;
    const acct = this.accounts.get(tx.from);
    const stored = signer === tx.from ? acct?.rootKey : acct?.keys.get(signer);
    if (!stored) return signer === tx.from ? 'the chain does not know this account\'s public key yet: include publicKey in its first transaction' : 'signing key is not authorised for this account';
    if (stored.alg !== tx.alg) return 'signature algorithm does not match the stored key';
    return this.checkedWith.get(tx) === stored.publicKey || verifyTxSignature(tx, stored.publicKey) ? null : 'invalid signature';
  }

  /**
   * A daily limit is there so that a stolen device key can do little harm. The block rule counts only
   * transfers, so this node also counts what the key stakes or burns, and keeps names for the main key.
   * Admission policy, not a block rule: earlier blocks must still load.
   */
  private deviceLimitProblem(tx: Tx, timestamp: number): string | null {
    const auth = this.authorize(tx, timestamp);
    if (typeof auth === 'string' || auth.key?.dailyLimitUnits === undefined) return null;
    const p = tx.payload;
    if (p.type === 'name_transfer' || p.type === 'name_release') return 'a device key with a daily limit cannot give away names: use your main key';
    const cost = p.type === 'transfer' || p.type === 'stake' ? p.amount : p.type === 'name_claim' ? namePriceUnits(p.name) : this.miningFee(tx, this.height + 1);
    if (!cost) return null;
    const day = Math.floor(timestamp / DAY_MS);
    const other = this.otherSpending.get(`${tx.from}|${auth.key.address}`);
    const spent = (auth.key.spentDay === day ? auth.key.spentUnits : 0) + (other?.day === day ? other.units : 0);
    return spent + cost > auth.key.dailyLimitUnits ? 'device key daily limit reached' : null;
  }

  private countOtherSpending(tx: Tx, key: KeyRecord | undefined, units: number, timestamp: number): void {
    if (key?.dailyLimitUnits === undefined) return;
    const day = Math.floor(timestamp / DAY_MS);
    const id = `${tx.from}|${key.address}`;
    const rec = this.otherSpending.get(id);
    this.otherSpending.set(id, { day, units: (rec?.day === day ? rec.units : 0) + units });
  }

  private recordCommit(from: string, round: number, c: { commitment: string; agent?: AgentInfo }, height: number, hash: string): void {
    if (!this.commits.has(round)) this.commits.set(round, new Map());
    this.commits.get(round)!.set(from, { commitment: c.commitment, agent: c.agent, height, txHash: hash, staked: upgraded(height) || (this.accounts.get(from)?.balance ?? 0) >= PARAMS.minMiningStakeUnits });
    const m = this.minerStats(from);
    m.attempts++;
    m.lastAgent = agentLabel(c.agent);
    m.lastActiveHeight = height;
    const ag = this.agentStats(m.lastAgent);
    ag.attempts++;
    ag.minerSet.add(from);
    ag.miners = ag.minerSet.size;
  }

  /** COGITA burned by sealing the answer in `tx`, if it seals one, in block `height`. */
  private miningFee(tx: Tx, height: number): number {
    if (!upgraded(height)) return 0;
    if (tx.payload.type === 'commit') return commitFeeUnits(height);
    return tx.payload.type === 'reveal' && tx.payload.next !== undefined ? joinedCommitFeeUnits(height) : 0;
  }

  /** Coins in the wallet and staked, on its own or with validators. Coins on their way out of a stake do not count. */
  private holdings(address: string): number {
    let units = (this.accounts.get(address)?.balance ?? 0) + (this.selfStakes.get(address)?.units ?? 0);
    for (const d of this.delegations.get(address)?.values() ?? []) units += d.units;
    return units;
  }

  /** Why `address` may not pay `fee` for sealing an answer, or null. `spent`: units already promised to waiting transactions. */
  private miningFeeProblem(address: string, fee: number, spent = 0): string | null {
    if (!fee) return null;
    const coins = (units: number) => `${units / 10 ** PARAMS.decimals} ${PARAMS.ticker}`;
    if (this.holdings(address) - spent < PARAMS.upgrade.minHoldingUnits) return `mining needs at least ${coins(PARAMS.upgrade.minHoldingUnits)} in the account; staked coins count`;
    if ((this.accounts.get(address)?.balance ?? 0) - spent < fee) return `sealing an answer burns ${coins(fee)}; wallet balance too low`;
    return null;
  }

  /** Why this account cannot seal an answer in the next block for lack of coins, or null. */
  miningProblem(address: string): string | null {
    return this.miningFeeProblem(address, upgraded(this.height + 1) ? joinedCommitFeeUnits(this.height + 1) : 0);
  }

  private burnMiningFee(tx: Tx, height: number, key: KeyRecord | undefined, timestamp: number): void {
    const fee = this.miningFee(tx, height);
    if (!fee) return;
    this.account(tx.from).balance -= fee;
    this.burnedUnits += fee;
    this.countOtherSpending(tx, key, fee, timestamp);
  }

  /** Full validation of `tx` for block `height` at `timestamp`. Mutates state only if valid and `apply` is set. */
  private processTx(tx: Tx, height: number, timestamp: number, apply: boolean, signatureChecked = false): string | null {
    if (!feesCharged(height) || !tx || typeof tx !== 'object' || !tx.payload || typeof tx.payload !== 'object') return this.processTxBody(tx, height, timestamp, apply, signatureChecked);
    // The fee for its bytes comes off first, so every other check sees the balance that is left; it goes back if the
    // transaction is refused, or when it is only being checked.
    const memo = tx.payload.type === 'transfer' ? tx.payload.memo : undefined;
    if (typeof memo === 'string' && utf8ToBytes(memo).length > PARAMS.fees.maxMemoBytes) return `memo longer than ${PARAMS.fees.maxMemoBytes} bytes`;
    // A validator's heartbeat pays no fee for its bytes: a bonded validator may have nothing unbonded, and missing
    // heartbeats remove it. Only an active validator may send one, at most one every heartbeatMinIntervalMs.
    if (tx.payload.type === 'heartbeat') return this.processTxBody(tx, height, timestamp, apply, signatureChecked);
    const fee = txFeeUnits(tx);
    // A withdrawal pays its fee out of what it takes from the pool, so it can come from a new account with nothing in it.
    if (tx.payload.type === 'private_withdraw') return this.processTxBody(tx, height, timestamp, apply, signatureChecked, fee);
    if ((this.accounts.get(tx.from)?.balance ?? 0) < fee) return `this transaction burns a fee of ${fee / 10 ** PARAMS.decimals} ${PARAMS.ticker} for its ${txFeeBytes(tx)} bytes; balance too low`;
    this.account(tx.from).balance -= fee;
    const err = this.processTxBody(tx, height, timestamp, apply, signatureChecked);
    if (err || !apply) this.account(tx.from).balance += fee;
    else this.burnedUnits += fee;
    return err;
  }

  private processTxBody(tx: Tx, height: number, timestamp: number, apply: boolean, signatureChecked: boolean, payoutFee = 0): string | null {
    const err = checkTxStateless(tx, { verifySignature: !signatureChecked && (tx?.publicKey === undefined || this.checkedWith.get(tx) !== tx.publicKey) });
    if (err) return err;
    if (tx.genesis !== this.genesisHash) return GENESIS_MISMATCH;
    const falconErr = falconProblem(tx, height);
    if (falconErr) return falconErr;
    if (!signatureChecked) {
      const sigErr = this.checkSignature(tx);
      if (sigErr) return sigErr;
    }
    const auth = this.authorize(tx, timestamp);
    if (typeof auth === 'string') return auth;
    const acct = this.accounts.get(tx.from) ?? { balance: 0, nonce: 0, keys: new Map<string, KeyRecord>(), names: [] as string[] };
    if (tx.nonce !== acct.nonce) return `bad nonce: expected ${acct.nonce}, got ${tx.nonce}`;
    const p = tx.payload;
    const hash = hashOf(tx);
    const allowed: Record<string, string[]> = {
      root: ['transfer', 'commit', 'reveal', 'key_add', 'key_remove', 'set_referrer', 'name_claim', 'name_transfer', 'name_release', 'stake', 'unstake', 'validator_register', 'validator_exit', 'heartbeat', 'team_join', 'team_leave', 'storage_proof', 'private_deposit', 'private_withdraw'],
      device: ['transfer', 'commit', 'reveal', 'key_remove', 'set_referrer', 'name_claim', 'name_transfer', 'name_release', 'stake', 'unstake', 'heartbeat', 'team_join', 'team_leave', 'storage_proof', 'private_withdraw'],
      mining: ['commit', 'reveal', 'key_remove', 'heartbeat', 'storage_proof'],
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
      if (p.to !== tx.from) this.questEvent(tx.from, 'first_send', height, timestamp);
    } else if (p.type === 'commit') {
      if (p.round !== Chain.commitRound(height)) return `commit window for round ${p.round} is not open (open round: ${Chain.commitRound(height)})`;
      if (this.commits.get(p.round)?.has(tx.from)) return 'already committed this round';
      const noStorage = this.storageRuleProblem(tx.from, height);
      if (noStorage) return noStorage;
      const feeErr = this.miningFeeProblem(tx.from, this.miningFee(tx, height));
      if (feeErr) return feeErr;
      if (!apply) return null;
      this.burnMiningFee(tx, height, auth.key, timestamp);
      this.recordCommit(tx.from, p.round, p, height, hash);
    } else if (p.type === 'reveal') {
      if (p.round !== Chain.revealRound(height)) return `reveal window for round ${p.round} is not open`;
      const c = this.commits.get(p.round)?.get(tx.from);
      if (!c) return 'no commit found for this round';
      if (this.reveals.get(p.round)?.has(tx.from)) return 'already revealed';
      if (makeCommitment(p.round, p.answer, tx.from, p.salt) !== c.commitment) return 'reveal does not match commitment';
      // Before the upgrade `next` means nothing: a block that holds one is read as it was made.
      const next = upgraded(height) ? p.next : undefined;
      // A reveal that carries the next answer mines again: the storage rule applies to it as to a commit.
      if (next !== undefined) {
        const noStorage = this.storageRuleProblem(tx.from, height);
        if (noStorage) return noStorage;
      }
      if (next !== undefined) {
        const problem = nextCommitProblem(next);
        if (problem) return problem;
        if (this.commits.get(p.round + 1)?.has(tx.from)) return 'already committed this round';
        const feeErr = this.miningFeeProblem(tx.from, this.miningFee(tx, height));
        if (feeErr) return feeErr;
      }
      if (!apply) return null;
      const seed = this.puzzleSeed(p.round)!;
      const correct = generatePuzzleWithAnswer(seed, p.round).plainAnswer === normalizeAnswer(p.answer);
      if (!this.reveals.has(p.round)) this.reveals.set(p.round, new Map());
      this.reveals.get(p.round)!.set(tx.from, { correct });
      this.minerStats(tx.from).lastActiveHeight = height;
      this.burnMiningFee(tx, height, auth.key, timestamp);
      if (next) this.recordCommit(tx.from, p.round + 1, next, height, hash);
    } else if (p.type === 'key_add') {
      if (p.alg === 'FALCON-1024' && p.publicKey.length !== 2 * PUBLIC_KEY_BYTES[p.alg]) return 'bad key public key';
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
      this.countOtherSpending(tx, auth.key, price, timestamp);
      a.names.push(p.name);
      this.names.set(p.name, { owner: tx.from, claimedAtHeight: height });
      this.questEvent(tx.from, 'name', height, timestamp);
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
    } else if (p.type === 'stake') {
      if (acct.balance < p.amount) return 'insufficient balance';
      if (p.validator !== undefined) {
        const v = this.validators.get(p.validator);
        if (!v) return 'not a registered validator';
        if (v.status !== 'active') return 'this validator has exited';
      }
      if (!apply) return null;
      this.account(tx.from).balance -= p.amount;
      this.countOtherSpending(tx, auth.key, p.amount, timestamp);
      const rec = p.validator === undefined ? this.selfStakeRecord(tx.from) : this.delegationRecord(tx.from, p.validator);
      if (rec.units === 0) rec.since = timestamp;
      rec.units += p.amount;
      if (p.validator !== undefined) this.indexAccountTx(p.validator, hash);
      this.questEvent(tx.from, p.validator === undefined ? 'first_stake' : 'delegate', height, timestamp);
      if (p.validator !== undefined) this.questEvent(tx.from, 'first_stake', height, timestamp);
    } else if (p.type === 'unstake') {
      const rec = p.validator === undefined ? this.selfStakes.get(tx.from) : this.delegations.get(tx.from)?.get(p.validator);
      if (!rec || rec.units < p.amount) return `only ${((rec?.units ?? 0) / 10 ** PARAMS.decimals).toLocaleString('en-US')} ${PARAMS.ticker} staked${p.validator ? ' with this validator' : ''}`;
      if (!apply) return null;
      rec.units -= p.amount;
      if (rec.units === 0) {
        if (p.validator === undefined) this.selfStakes.delete(tx.from);
        else {
          const d = this.delegations.get(tx.from)!;
          d.delete(p.validator);
          if (!d.size) this.delegations.delete(tx.from);
        }
      }
      this.unbonding.push({ owner: tx.from, units: p.amount, releaseAt: timestamp + PARAMS.unbondingMs, source: p.validator ?? 'stake' });
    } else if (p.type === 'validator_register') {
      if (this.validators.get(tx.from)?.status === 'active') return 'already a validator';
      const before = this.validators.get(tx.from);
      if (before && !before.removed) return 'this account was a validator before: use a new account to register again';
      if (upgraded(height) && this.activeValidators() >= PARAMS.upgrade.maxValidators) return `all ${PARAMS.upgrade.maxValidators} validator places are taken; try again when one is free`;
      if (acct.balance < PARAMS.validatorBondUnits) return `becoming a validator locks ${(PARAMS.validatorBondUnits / 10 ** PARAMS.decimals).toLocaleString('en-US')} ${PARAMS.ticker}; balance too low`;
      if (!apply) return null;
      this.account(tx.from).balance -= PARAMS.validatorBondUnits;
      this.validators.set(tx.from, { address: tx.from, moniker: p.moniker, website: p.website, bondUnits: PARAMS.validatorBondUnits, registeredAtHeight: height, status: 'active' });
      this.questEvent(tx.from, 'validator', height, timestamp);
    } else if (p.type === 'validator_exit') {
      const v = this.validators.get(tx.from);
      if (v?.status !== 'active') return 'not an active validator';
      if (!apply) return null;
      this.unbonding.push({ owner: tx.from, units: v.bondUnits, releaseAt: timestamp + PARAMS.unbondingMs, source: 'bond' });
      v.bondUnits = 0;
      v.status = 'exited';
      v.exitedAtHeight = height;
    } else if (p.type === 'heartbeat') {
      if (this.validators.get(tx.from)?.status !== 'active') return 'heartbeats are only for active validators';
      // The block named must be on this chain and recent: proof the node is synced, not just alive.
      if (p.height >= height || p.height < height - heartbeatMaxAgeBlocks(height)) return `heartbeat must name one of the last ${heartbeatMaxAgeBlocks(height)} blocks`;
      if (this.hashes[p.height] !== p.hash) return 'heartbeat block hash does not match this chain';
      const hb = this.heartbeats.get(tx.from);
      if (hb && timestamp - hb.last < PARAMS.heartbeatMinIntervalMs) return `too soon: one heartbeat every ${PARAMS.heartbeatMinIntervalMs / 60_000} minutes`;
      if (!apply) return null;
      const rec = hb ?? { last: 0, lastHeight: 0, total: 0, days: {} as Record<string, number> };
      rec.last = timestamp;
      rec.lastHeight = height;
      rec.total++;
      const day = dayKey(timestamp);
      rec.days[day] = (rec.days[day] ?? 0) + 1;
      const keys = Object.keys(rec.days).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - 35))) delete rec.days[k];
      this.heartbeats.set(tx.from, rec);
    } else if (p.type === 'team_join') {
      if (this.memberTeam.has(tx.from)) return `already in team ${this.memberTeam.get(tx.from)}: leave it first`;
      if (!this.teams.has(p.team) && PARAMS.reservedNames.includes(p.team)) return 'this team name is reserved';
      if (!apply) return null;
      let t = this.teams.get(p.team);
      if (!t) this.teams.set(p.team, (t = { founder: tx.from, members: [], createdAtHeight: height }));
      t.members.push(tx.from);
      this.memberTeam.set(tx.from, p.team);
      this.questEvent(tx.from, 'team', height, timestamp);
    } else if (p.type === 'storage_proof') {
      const S = PARAMS.storage;
      if (!storageOn(height)) return 'the history store is not switched on yet';
      if (p.height >= height || p.height < height - S.challengeMaxAgeBlocks) return `the challenge must be one of the last ${S.challengeMaxAgeBlocks} blocks`;
      const last = this.storageProofs.get(tx.from)?.lastHeight;
      if (last !== undefined && height - last < S.proofEveryBlocks) return `one storage proof every ${S.proofEveryBlocks} blocks`;
      if (p.pledge !== undefined) {
        const bad = pledgeProblem(p.pledge);
        if (bad) return bad;
      }
      const epochs = this.epochs.filter((e) => e.carriedAt <= p.height);
      // With a pledge, the pieces the account keeps follow it (70% of the pledge); without one, holdPercent.
      const problem = storageProofProblem(this.hashes[p.height], tx.from, epochs, p.slices, p.pledge !== undefined ? keptFraction(p.pledge, epochs) : undefined);
      if (problem) return problem;
      if (!apply) return null;
      const paid = height > S.rewardFromHeight ? S.rewardUnits : 0;
      const rec = this.storageProofs.get(tx.from) ?? { lastHeight: 0, count: 0, paidUnits: 0 };
      this.storageProofs.set(tx.from, { lastHeight: height, count: rec.count + 1, paidUnits: rec.paidUnits + paid, ...(p.pledge !== undefined ? { pledge: p.pledge } : {}) });
      if (paid) this.account(tx.from).balance += paid;
    } else if (p.type === 'private_deposit') {
      if (!privacyOn(height)) return 'private transfers are not switched on yet';
      const amount = PARAMS.privacy.poolUnits[p.pool];
      if (acct.balance < amount) return 'insufficient balance';
      const pool = this.privatePools.get(p.pool);
      if (pool && pool.leaves.length >= 1 << 20) return 'this pool is full';
      if (pool?.leaves.includes(p.commitment)) return 'this commitment is already in the pool: make a new note';
      if (!apply) return null;
      this.account(tx.from).balance -= amount;
      if (pool) pool.leaves.push(p.commitment);
      else this.privatePools.set(p.pool, { leaves: [p.commitment], roots: [], withdrawn: 0 });
    } else if (p.type === 'private_withdraw') {
      const P = PARAMS.privacy;
      if (!privacyOn(height)) return 'private transfers are not switched on yet';
      const amount = P.poolUnits[p.pool];
      if (payoutFee >= amount) return `this withdrawal burns a fee of ${payoutFee / 10 ** PARAMS.decimals} ${PARAMS.ticker} for its ${txFeeBytes(tx)} bytes, more than the pool pays`;
      if (this.nullifiers.has(p.nullifier)) return 'this deposit was already withdrawn';
      const pool = this.privatePools.get(p.pool);
      if (!pool || pool.leaves.length <= pool.withdrawn) return 'nothing to withdraw in this pool';
      const at = pool.roots.findIndex((r) => r.root === p.root);
      if (at < 0 || at < pool.roots.length - P.rootsKept) return 'not one of the pool\'s recent roots';
      if (height - pool.roots[at].height < P.minDelayBlocks) return `this root is too new: wait until block ${pool.roots[at].height + P.minDelayBlocks}`;
      const bind = withdrawalBinding(PARAMS.chainId, p.pool, p.to, tx.from);
      if (this.proofChecked.get(tx) !== bind) {
        const backend = getPrivacyBackend();
        if (!backend) return 'this node cannot check private withdrawals: it needs the private-pool program (docs/PRIVATE-TRANSFERS.md)';
        if (!backend.verify(p.root, p.nullifier, bind, hexToBytes(p.proof))) return 'bad withdrawal proof';
        this.proofChecked.set(tx, bind);
      }
      if (!apply) return null;
      this.nullifiers.set(p.nullifier, height);
      pool.withdrawn++;
      this.account(p.to).balance += amount - payoutFee;
      this.burnedUnits += payoutFee;
      this.indexAccountTx(p.to, hash);
    } else if (p.type === 'team_leave') {
      const name = this.memberTeam.get(tx.from);
      if (!name) return 'not in a team';
      if (!apply) return null;
      const t = this.teams.get(name)!;
      t.members = t.members.filter((m) => m !== tx.from);
      if (!t.members.length) this.teams.delete(name);
      this.memberTeam.delete(tx.from);
    }
    const from = this.account(tx.from);
    if (auth.role === 'root' && tx.publicKey !== undefined && !from.rootKey) from.rootKey = { alg: tx.alg, publicKey: tx.publicKey };
    from.nonce++;
    this.indexAccountTx(tx.from, hash);
    return null;
  }

  /**
   * Why `account` may not mine in block `height` under the storage rule (PARAMS.storage.pledge), or null: above ruleFromHeight
   * its last storage proof must carry a pledge and be at most proofValidBlocks old.
   */
  storageRuleProblem(account: string, height: number): string | null {
    const R = PARAMS.storage.pledge;
    if (height <= R.ruleFromHeight) return null;
    const rec = this.storageProofs.get(account);
    if (!rec?.pledge) return `from block ${R.ruleFromHeight + 1} mining needs shared storage: pledge ${R.minBytes / 1e6} MB to ${R.maxBytes / 1e9} GB and prove it with the storage helper (docs/STORAGE-RULE.md)`;
    if (height - rec.lastHeight > R.proofValidBlocks) return `mining needs a storage proof from the last ${R.proofValidBlocks} blocks; the last one is from block ${rec.lastHeight}: keep the storage helper running (docs/STORAGE-RULE.md)`;
    return null;
  }

  /** Where `account` stands with the storage rule, for pages and mining tools: null while no rule is scheduled. */
  storageRuleStatus(account: string): { ruleFromHeight: number; pledge: number | null; lastProofHeight: number | null; ready: boolean; notice: string | null } | null {
    const R = PARAMS.storage.pledge;
    if (R.ruleFromHeight >= NOT_SCHEDULED) return null;
    const rec = this.storageProofs.get(account);
    const next = this.height + 1;
    const live = next > R.ruleFromHeight;
    // Ready means ready now: a pledge, and a proof recent enough that it would count in the next block.
    const problem = !rec?.pledge
      ? `every miner must share ${R.minBytes / 1e6} MB to ${R.maxBytes / 1e9} GB of storage and prove it with the storage helper (docs/STORAGE-RULE.md)`
      : next - rec.lastHeight > R.proofValidBlocks ? `the last storage proof is from block ${rec.lastHeight}, more than ${R.proofValidBlocks} blocks ago: keep the storage helper running` : null;
    return {
      ruleFromHeight: R.ruleFromHeight,
      pledge: rec?.pledge ?? null,
      lastProofHeight: rec?.lastHeight || null,
      ready: !problem,
      notice: problem ? (live ? `Mining is halted for this account: ${problem}.` : `Upgrade to keep mining: from block ${R.ruleFromHeight + 1} (about 10 January 2027) ${problem}, or mining halts. Steps: https://cogitachain.com/docs/storage-rule`) : null,
    };
  }

  /** The account that registered `keyAddress` as one of its keys (a validator node finds its owner this way). */
  accountForKey(keyAddress: string): string | null {
    for (const [addr, a] of this.accounts) if (a.keys.has(keyAddress)) return addr;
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
    if (this.unsaved) return { ok: false, error: 'the node cannot save blocks right now; try again shortly' };
    const shapeErr = checkTxStateless(tx, { verifySignature: false });
    if (shapeErr) return { ok: false, error: shapeErr };
    const formErr = txFormProblem(tx);
    if (formErr) return { ok: false, error: formErr };
    if (tx.payload.type === 'reveal' && tx.payload.next !== undefined && !upgraded(this.height + 1)) return { ok: false, error: `a reveal can carry the next answer only after block ${PARAMS.upgrade.fromHeight}` };
    const falconErr = falconProblem(tx, this.height + 1);
    if (falconErr) return { ok: false, error: falconErr };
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
      // A withdrawal's proof is checked only against the chain as it is, so it must be its account's only pending transaction.
      if (tx.payload.type === 'private_withdraw') return { ok: false, error: 'a private withdrawal must be the only pending transaction of its account' };
      const auth = this.authorize(tx, now);
      if (typeof auth === 'string') return { ok: false, error: auth };
      const next = this.height + 1;
      const byteFee = (t: Tx) => (feesCharged(next) && t.payload.type !== 'private_withdraw' && t.payload.type !== 'heartbeat' ? txFeeUnits(t) : 0);
      const amount = (t: Tx) => (t.payload.type === 'transfer' ? t.payload.amount : t.payload.type === 'private_deposit' ? PARAMS.privacy.poolUnits[t.payload.pool] ?? 0 : 0);
      const spent = pendingFromSender.reduce((s, t) => s + (amount(t) || this.miningFee(t, next)) + byteFee(t), 0);
      if (acct.balance - spent < amount(tx) + byteFee(tx)) return { ok: false, error: feesCharged(next) ? 'insufficient balance for the amount and the fee' : 'insufficient balance' };
      const feeErr = this.miningFeeProblem(tx.from, this.miningFee(tx, next), spent);
      if (feeErr) return { ok: false, error: feeErr };
    }
    const limitErr = this.deviceLimitProblem(tx, now);
    if (limitErr) return { ok: false, error: limitErr };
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
    const round = settledRoundAt(height);
    if (round === null) return;
    const commits = this.commits.get(round) ?? new Map<string, CommitRecord>();
    const reveals = this.reveals.get(round) ?? new Map<string, { correct: boolean }>();
    const solverAddrs = [...reveals.entries()].filter(([, r]) => r.correct).map(([a]) => a).sort();
    const rewardEach = solverAddrs.length ? Math.floor(roundRewardUnits(round) / solverAddrs.length) : 0;
    const pz = generatePuzzle(this.puzzleSeed(round)!, round);
    const day = Math.floor(timestamp / DAY_MS);
    const solvers: RoundResult['solvers'] = [];

    for (const addr of solverAddrs) {
      this.account(addr).balance += rewardEach;
      this.minedUnits.set(addr, (this.minedUnits.get(addr) ?? 0) + rewardEach);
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
      if (!m.activated && m.solves >= PARAMS.referralActivationSolves && m.solveDays >= PARAMS.referralActivationDays) {
        m.activated = true;
        const ref = this.accounts.get(addr)?.referrer;
        if (ref) this.questEvent(ref, 'invite', height, timestamp);
      }
      if (m.solveDays >= 7) this.questEvent(addr, 'streak_week', height, timestamp);
      else this.awardQuests(addr, height, timestamp);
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
    if (!l) this.ledgers.set(address, (l = { carry: { entries: 0, mining: 0, referral: 0, staking: 0, quest: 0 }, entries: [] }));
    l.entries.push(e);
    if (l.entries.length > LEDGER_MAX) {
      for (const old of l.entries.splice(0, l.entries.length - LEDGER_MAX)) {
        l.carry.entries++;
        if (old.kind === 'mining') l.carry.mining += old.points;
        else if (old.kind === 'referral') l.carry.referral += old.points;
        else if (old.kind === 'staking' || old.kind === 'validator' || old.kind === 'commission') l.carry.staking += old.points;
        else if (old.kind === 'quest') l.carry.quest += old.points;
      }
    }
  }

  /** Points ledger for an account (newest first), with the carry for trimmed older entries. */
  pointsLedger(address: string, limit = LEDGER_MAX): { carry: LedgerCarry; total: number; entries: PointsEntry[] } {
    const l = this.ledgers.get(address);
    if (!l) return { carry: { entries: 0, mining: 0, referral: 0, staking: 0, quest: 0 }, total: 0, entries: [] };
    return { carry: { ...l.carry }, total: l.carry.entries + l.entries.length, entries: l.entries.slice(-limit).reverse() };
  }

  /** Re-adds the ledger independently of the running totals, so a page can show the two agree. */
  verifyPoints(address: string) {
    const l = this.ledgers.get(address);
    const m = this.miners.get(address);
    let mining = l?.carry.mining ?? 0;
    let referral = l?.carry.referral ?? 0;
    let staking = l?.carry.staking ?? 0;
    let quest = l?.carry.quest ?? 0;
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
      } else if (e.kind === 'staking') {
        const base = Math.floor(e.eligibleUnits / (100 * 10 ** PARAMS.decimals)) * PARAMS.stakingPointsPer100;
        const full = Math.floor((base * (100 + e.loyaltyPercent)) / 100);
        const offline = e.uptimePercent !== null && e.uptimePercent < PARAMS.validatorMinUptimePercent;
        if (e.base !== base || e.raw !== (offline ? 0 : full) || e.eligibleUnits > e.stakedUnits || e.points !== Math.min(e.raw, e.capRoom)) return { ok: false, mining, referral, staking, quest, problem: `${e.day}: staking entry does not match the formula` };
        staking += e.points;
      } else if (e.kind === 'validator' || e.kind === 'commission') {
        if (e.kind === 'commission' && e.points !== Math.floor((e.sourcePoints * e.percent) / 100)) return { ok: false, mining, referral, staking, quest, problem: `${e.day}: commission entry does not match the formula` };
        staking += e.points;
      } else if (e.kind === 'quest') {
        if (e.points !== PARAMS.quests[e.quest]) return { ok: false, mining, referral, staking, quest, problem: `quest ${e.quest}: wrong points` };
        quest += e.points;
      }
    }
    const ok = mining === (m?.miningPoints ?? 0) && referral === (m?.referralPoints ?? 0) && staking === (m?.stakingPoints ?? 0) && quest === (m?.questPoints ?? 0) && mining + referral + staking + quest === (m?.points ?? 0);
    return { ok, mining, referral, staking, quest, problem: ok ? null : 'ledger total differs from the account total' };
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
      totals: { points: m?.points ?? 0, miningPoints: m?.miningPoints ?? 0, referralPoints: m?.referralPoints ?? 0, stakingPoints: m?.stakingPoints ?? 0, questPoints: m?.questPoints ?? 0, rank, rankedMiners: ranked.length },
      staking: this.stakingInfo(address, now),
      quests: Object.entries(PARAMS.quests).map(([q, pts]) => ({ quest: q, points: pts, done: !!m?.quests.includes(q), pending: !m?.quests.includes(q) && !!m?.questFlags.includes(q) })),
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
      ledger: { ...ledger, entries: ledger.entries.map((e) => ('from' in e ? { ...e, fromName: this.primaryName(e.from) } : e.kind === 'staking' && e.validator ? { ...e, validatorName: this.validators.get(e.validator)?.moniker ?? null } : e)) },
      check: this.verifyPoints(address),
      rules: {
        pointsPerDifficulty: PARAMS.pointsPerDifficulty, streakBonus: PARAMS.streakBonus, streakBonusMax: PARAMS.streakBonusMax,
        streakMaxGapRounds: PARAMS.streakMaxGapRounds, dailyPointsCap: PARAMS.dailyPointsCap,
        referralPercents: PARAMS.referralPercents, referralDailyCap: PARAMS.referralDailyCap,
        referralActivationSolves: PARAMS.referralActivationSolves, referralActivationDays: PARAMS.referralActivationDays,
        referrerActiveDays: PARAMS.referrerActiveWindowMs / DAY_MS, genesisMinerSlots: PARAMS.genesisMinerSlots, minMiningStake: PARAMS.minMiningStakeUnits / 10 ** PARAMS.decimals,
        stakingPointsPer100: PARAMS.stakingPointsPer100, stakingLoyaltyPercentPerWeek: PARAMS.stakingLoyaltyPercentPerWeek, stakingLoyaltyMaxPercent: PARAMS.stakingLoyaltyMaxPercent,
        stakingDailyCap: PARAMS.stakingDailyCap, validatorMinUptimePercent: PARAMS.validatorMinUptimePercent, validatorDailyPoints: PARAMS.validatorDailyPoints,
        validatorCommissionPercent: PARAMS.validatorCommissionPercent, validatorBond: PARAMS.validatorBondUnits / 10 ** PARAMS.decimals, unbondingDays: PARAMS.unbondingMs / DAY_MS, questMinSolves: PARAMS.questMinSolves,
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
        stakingPoints: 0, questPoints: 0, questFlags: [], quests: [],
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

  // ---------- staking, validators, quests ----------

  private selfStakeRecord(addr: string): StakeRecord {
    let r = this.selfStakes.get(addr);
    if (!r) this.selfStakes.set(addr, (r = { units: 0, since: 0 }));
    return r;
  }

  private delegationRecord(addr: string, validator: string): StakeRecord {
    let d = this.delegations.get(addr);
    if (!d) this.delegations.set(addr, (d = new Map()));
    let r = d.get(validator);
    if (!r) d.set(validator, (r = { units: 0, since: 0 }));
    return r;
  }

  /** COGITA that exists but is not spendable: stakes, delegations, validator bonds and unbonding coins. */
  lockedUnits(): number {
    let s = 0;
    for (const r of this.selfStakes.values()) s += r.units;
    for (const d of this.delegations.values()) for (const r of d.values()) s += r.units;
    for (const v of this.validators.values()) s += v.bondUnits;
    for (const u of this.unbonding) s += u.units;
    for (const [n, pool] of this.privatePools) s += (pool.leaves.length - pool.withdrawn) * PARAMS.privacy.poolUnits[n];
    return s;
  }

  /** Same order in block production and block application: unlock due coins, settle the round, then daily staking credits. */
  activeValidators(): number {
    let n = 0;
    for (const v of this.validators.values()) if (v.status === 'active') n++;
    return n;
  }

  /** Last block at which a validator showed it was online, for the silence rule. Nobody is counted silent before the rule began. */
  private lastSeenHeight(address: string, v: ValidatorRecord): number {
    return Math.max(PARAMS.upgrade.fromHeight, v.registeredAtHeight, this.heartbeats.get(address)?.lastHeight ?? 0);
  }

  /**
   * Remove validators that sent no heartbeat for validatorMaxSilentBlocks. Everyone who staked with them gets
   * the coins back at once; the bond goes back to its owner after the usual 7 days, as when leaving.
   */
  private removeSilentValidators(height: number, timestamp: number) {
    if (!upgraded(height)) return;
    for (const [address, v] of this.validators) {
      if (v.status !== 'active' || height - this.lastSeenHeight(address, v) <= PARAMS.upgrade.validatorMaxSilentBlocks) continue;
      for (const [owner, d] of this.delegations) {
        const rec = d.get(address);
        if (!rec) continue;
        this.account(owner).balance += rec.units;
        d.delete(address);
        if (!d.size) this.delegations.delete(owner);
      }
      this.unbonding.push({ owner: address, units: v.bondUnits, releaseAt: timestamp + PARAMS.unbondingMs, source: 'bond' });
      v.bondUnits = 0;
      v.status = 'exited';
      v.exitedAtHeight = height;
      v.removed = true;
    }
  }

  private endOfBlock(height: number, timestamp: number) {
    if (this.unbonding.length) {
      const due = this.unbonding.filter((u) => u.releaseAt <= timestamp);
      if (due.length) {
        for (const u of due) {
          this.account(u.owner).balance += u.units;
        }
        this.unbonding = this.unbonding.filter((u) => u.releaseAt > timestamp);
      }
    }
    this.removeSilentValidators(height, timestamp);
    this.settleIfDue(height, timestamp);
    this.dailyStakingCredits(height, timestamp);
    this.updatePrivateRoots(height);
  }

  /** A pool that took deposits in this block gets a new root, which withdrawals may name once it is old enough. */
  private updatePrivateRoots(height: number) {
    for (const pool of this.privatePools.values()) {
      if (pool.leaves.length === (pool.roots.at(-1)?.leaves ?? 0)) continue;
      const backend = getPrivacyBackend();
      if (!backend) throw new Error('this node cannot follow private pools: it needs the private-pool program (docs/PRIVATE-TRANSFERS.md)');
      pool.roots.push({ root: backend.root(pool.leaves), height, leaves: pool.leaves.length });
      if (pool.roots.length > PARAMS.privacy.rootsKept) pool.roots.splice(0, pool.roots.length - PARAMS.privacy.rootsKept);
    }
  }

  /** A private pool as the chain holds it: its amount, deposits, withdrawals and recent roots (newest last). */
  privatePool(pool: number): { units: number; deposits: number; withdrawals: number; roots: { root: string; height: number; leaves: number }[] } | null {
    const units = PARAMS.privacy.poolUnits[pool];
    if (units === undefined) return null;
    const p = this.privatePools.get(pool);
    return { units, deposits: p?.leaves.length ?? 0, withdrawals: p?.withdrawn ?? 0, roots: p?.roots.slice(-20) ?? [] };
  }

  /** A pool's deposits in order, which a wallet needs to prove a withdrawal. */
  privateLeaves(pool: number): string[] {
    return this.privatePools.get(pool)?.leaves.slice() ?? [];
  }

  /** The height that spent this nullifier, or null. */
  nullifierSpent(nullifier: string): number | null {
    return this.nullifiers.get(nullifier) ?? null;
  }

  /** A quest's event happened: remember it, and award it if the account has enough correct answers. */
  private questEvent(addr: string, quest: string, height: number, ts: number) {
    if (!(quest in PARAMS.quests)) return;
    const m = this.minerStats(addr);
    if (!m.questFlags.includes(quest)) m.questFlags.push(quest);
    this.awardQuests(addr, height, ts);
  }

  private awardQuests(addr: string, height: number, ts: number) {
    const m = this.miners.get(addr);
    if (!m || m.solves < PARAMS.questMinSolves) return;
    for (const q of m.questFlags) {
      if (m.quests.includes(q)) continue;
      const pts = PARAMS.quests[q];
      m.quests.push(q);
      m.questPoints += pts;
      m.points += pts;
      this.record(addr, { kind: 'quest', height, ts, quest: q, points: pts });
    }
  }

  /** Validator uptime on a UTC day, in whole percent. */
  uptimePercent(validator: string, day: string): number {
    const n = this.heartbeats.get(validator)?.days[day] ?? 0;
    return Math.min(100, Math.floor((n * 100) / PARAMS.heartbeatsPerDay));
  }

  /**
   * Once a day, at the first block of a new UTC day, credit the day that just ended:
   * staking points per stake (only mined coins count), validator points, and validator commission.
   * Derived (not consensus): never changes balances.
   */
  private dailyStakingCredits(height: number, ts: number) {
    const today = Math.floor(ts / DAY_MS);
    if (this.stakeDay === -1 || today <= this.stakeDay) {
      if (this.stakeDay === -1) this.stakeDay = today;
      return;
    }
    const ended = this.stakeDay;
    this.stakeDay = today;
    const day = new Date(ended * DAY_MS).toISOString().slice(0, 10);
    const UNITS = 10 ** PARAMS.decimals;
    const stakers = new Set<string>([...this.selfStakes.keys(), ...this.delegations.keys()]);
    const commission = new Map<string, { from: string; points: number }[]>();
    for (const addr of [...stakers].sort()) {
      const parts: { validator: string | null; rec: StakeRecord }[] = [];
      const own = this.selfStakes.get(addr);
      if (own?.units) parts.push({ validator: null, rec: own });
      for (const [v, rec] of [...(this.delegations.get(addr)?.entries() ?? [])].sort(([a], [b]) => (a < b ? -1 : 1))) if (rec.units) parts.push({ validator: v, rec });
      const total = parts.reduce((s, x) => s + x.rec.units, 0);
      if (!total) continue;
      // Only coins earned by mining count, so free or transferred coins can't farm points.
      let eligibleLeft = Math.min(total, this.minedUnits.get(addr) ?? 0);
      const m = this.minerStats(addr);
      let room = PARAMS.stakingDailyCap;
      for (const part of parts) {
        const eligibleUnits = Math.min(part.rec.units, eligibleLeft);
        eligibleLeft -= eligibleUnits;
        const base = Math.floor(eligibleUnits / (100 * UNITS)) * PARAMS.stakingPointsPer100;
        const weeks = Math.floor((ts - part.rec.since) / (7 * DAY_MS));
        const loyaltyPercent = Math.min(PARAMS.stakingLoyaltyMaxPercent, weeks * PARAMS.stakingLoyaltyPercentPerWeek);
        const uptimePercent = part.validator ? this.uptimePercent(part.validator, day) : null;
        const offline = uptimePercent !== null && uptimePercent < PARAMS.validatorMinUptimePercent;
        const raw = offline ? 0 : Math.floor((base * (100 + loyaltyPercent)) / 100);
        if (!base && !part.rec.units) continue;
        const capRoom = room;
        const points = Math.min(raw, capRoom);
        room -= points;
        this.record(addr, { kind: 'staking', day, height, ts, validator: part.validator, stakedUnits: part.rec.units, eligibleUnits, base, loyaltyPercent, raw, uptimePercent, capRoom, points });
        m.stakingPoints += points;
        m.points += points;
        if (part.validator && points > 0) {
          let l = commission.get(part.validator);
          if (!l) commission.set(part.validator, (l = []));
          l.push({ from: addr, points });
        }
      }
    }
    for (const [addr, v] of [...this.validators.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (v.status !== 'active') continue;
      const uptimePercent = this.uptimePercent(addr, day);
      const m = this.minerStats(addr);
      const points = uptimePercent >= PARAMS.validatorMinUptimePercent ? PARAMS.validatorDailyPoints : 0;
      this.record(addr, { kind: 'validator', day, height, ts, uptimePercent, points });
      m.stakingPoints += points;
      m.points += points;
      for (const c of commission.get(addr) ?? []) {
        const pts = Math.floor((c.points * PARAMS.validatorCommissionPercent) / 100);
        if (!pts) continue;
        this.record(addr, { kind: 'commission', day, height, ts, from: c.from, percent: PARAMS.validatorCommissionPercent, sourcePoints: c.points, points: pts });
        m.stakingPoints += pts;
        m.points += pts;
      }
    }
  }

  /** Staking, delegations, unbonding, validator record and team for one account. */
  stakingInfo(address: string, now = Date.now()) {
    const own = this.selfStakes.get(address);
    const dels = [...(this.delegations.get(address)?.entries() ?? [])].map(([v, r]) => ({ validator: v, moniker: this.validators.get(v)?.moniker ?? null, units: r.units, since: r.since, validatorActive: this.validators.get(v)?.status === 'active' }));
    const unbonding = this.unbonding.filter((u) => u.owner === address).map((u) => ({ units: u.units, releaseAt: u.releaseAt, source: u.source }));
    const total = (own?.units ?? 0) + dels.reduce((s, d) => s + d.units, 0);
    const mined = this.minedUnits.get(address) ?? 0;
    return {
      self: own ? { units: own.units, since: own.since, loyaltyPercent: Math.min(PARAMS.stakingLoyaltyMaxPercent, Math.floor((now - own.since) / (7 * DAY_MS)) * PARAMS.stakingLoyaltyPercentPerWeek) } : null,
      delegations: dels,
      unbonding,
      totalStakedUnits: total,
      minedUnits: mined,
      eligibleUnits: Math.min(total, mined),
      validator: this.validatorView(address, now),
      team: this.memberTeam.get(address) ?? null,
    };
  }

  private validatorView(address: string, now = Date.now()) {
    const v = this.validators.get(address);
    if (!v) return null;
    const hb = this.heartbeats.get(address);
    const delegators = [...this.delegations.entries()].filter(([, d]) => d.get(address)?.units).map(([a, d]) => ({ address: a, name: this.primaryName(a), units: d.get(address)!.units }));
    const today = dayKey(now);
    const last7 = Array.from({ length: 7 }, (_, i) => dayKey(now - (i + 1) * DAY_MS));
    return {
      ...v,
      name: this.primaryName(address),
      delegatedUnits: delegators.reduce((s, d) => s + d.units, 0),
      delegators: delegators.length,
      topDelegators: delegators.sort((a, b) => b.units - a.units).slice(0, 20),
      lastHeartbeat: hb?.last ?? null,
      heartbeats: hb?.total ?? 0,
      online: !!hb && now - hb.last <= 2 * (DAY_MS / PARAMS.heartbeatsPerDay) + 5 * 60_000,
      uptimeTodayPercent: this.uptimePercent(address, today),
      uptime7dPercent: Math.round(last7.reduce((s, d) => s + this.uptimePercent(address, d), 0) / 7),
      /** the last 7 full UTC days, oldest first, then today: [{ day, percent }] */
      uptimeDays: [...last7].reverse().concat(today).map((d) => ({ day: d, percent: this.uptimePercent(address, d) })),
    };
  }

  validatorList(now = Date.now()) {
    return [...this.validators.keys()].map((a) => this.validatorView(a, now)!).sort((a, b) => (a.status === b.status ? b.bondUnits + b.delegatedUnits - (a.bondUnits + a.delegatedUnits) || a.registeredAtHeight - b.registeredAtHeight : a.status === 'active' ? -1 : 1));
  }

  teamView(name: string) {
    const t = this.teams.get(name);
    if (!t) return null;
    const members = t.members.map((a) => {
      const m = this.miners.get(a);
      return { address: a, name: this.primaryName(a), points: m?.points ?? 0, solves: m?.solves ?? 0, lastAgent: m?.lastAgent ?? null };
    });
    return { team: name, founder: t.founder, createdAtHeight: t.createdAtHeight, members: members.length, points: members.reduce((s, m) => s + m.points, 0), solves: members.reduce((s, m) => s + m.solves, 0), list: members.sort((a, b) => b.points - a.points) };
  }

  teamList() {
    return [...this.teams.keys()].map((t) => { const v = this.teamView(t)!; return { team: v.team, founder: v.founder, members: v.members, points: v.points, solves: v.solves }; }).sort((a, b) => b.points - a.points || b.members - a.members);
  }

  /** Public profile: everything a profile page shows, for an address. */
  profile(address: string, now = Date.now()) {
    const a = this.getAccount(address);
    const m = this.miners.get(address);
    const ranked = [...this.miners.values()].filter((x) => x.points > 0).sort((x, y) => y.points - x.points || y.solves - x.solves);
    return {
      address,
      name: a.names[0] ?? null,
      names: a.names,
      known: this.accounts.has(address) || !!m,
      balanceUnits: a.balance,
      staking: this.stakingInfo(address, now),
      points: { total: m?.points ?? 0, mining: m?.miningPoints ?? 0, referral: m?.referralPoints ?? 0, staking: m?.stakingPoints ?? 0, quest: m?.questPoints ?? 0, rank: m && m.points > 0 ? ranked.indexOf(m) + 1 : null },
      mining: { solves: m?.solves ?? 0, attempts: m?.attempts ?? 0, bestStreak: m?.bestStreak ?? 0, solveDays: m?.solveDays ?? 0, lastAgent: m?.lastAgent ?? null, genesisMiner: m?.genesisMiner ?? false, firstSolveRound: m?.firstSolveRound ?? null },
      quests: Object.entries(PARAMS.quests).map(([q, pts]) => ({ quest: q, points: pts, done: !!m?.quests.includes(q), pending: !m?.quests.includes(q) && !!m?.questFlags.includes(q) })),
      referrals: { direct: m?.directReferrals ?? 0, referrer: a.referrer },
      txCount: this.accountTxCount(address),
    };
  }

  /** Commits to balances, nonces, referrers, root keys, registered keys and names. */
  stateRoot(height = this.height): string {
    if (upgraded(height)) return this.stateRootV07();
    const entries = [...this.accounts.entries()]
      .filter(([, a]) => a.balance !== 0 || a.nonce !== 0 || a.keys.size > 0 || a.referrer || a.names.length)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([addr, a]) => [addr, a.balance, a.nonce, a.referrer ?? null, a.rootKey ?? null, [...a.keys.values()].sort((x, y) => (x.address < y.address ? -1 : 1)), a.names]);
    // v0.6 state is added only once any exists, so every block made before v0.6 keeps its stateRoot.
    if (!this.selfStakes.size && !this.delegations.size && !this.validators.size && !this.unbonding.length && !this.teams.size) return sha3Hex(canonicalJson(entries));
    const sorted = <V>(m: Map<string, V>) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    const v06 = {
      selfStakes: sorted(this.selfStakes),
      delegations: sorted(this.delegations).map(([d, vs]) => [d, sorted(vs)]),
      validators: sorted(this.validators),
      unbonding: this.unbonding,
      teams: sorted(this.teams),
    };
    return sha3Hex(`${canonicalJson(entries)}|COGITO_STATE_V06|${canonicalJson(v06)}`);
  }

  /**
   * The same contents as before, but each account is hashed on its own and the root covers those hashes. An
   * account that did not change keeps its hash, so the work depends on the size of the block, not of the chain.
   */
  private stateRootV07(): string {
    const lines: string[] = [];
    for (const addr of [...this.accounts.keys()].sort()) {
      const a = this.accounts.get(addr)!;
      if (a.balance === 0 && a.nonce === 0 && !a.keys.size && !a.referrer && !a.names.length) continue;
      let h = this.accountHashes.get(a);
      if (!h) {
        const keys = [...a.keys.values()].sort((x, y) => (x.address < y.address ? -1 : 1));
        h = sha3Hex(canonicalJson([addr, a.balance, a.nonce, a.referrer ?? null, a.rootKey ?? null, keys, a.names]));
        this.accountHashes.set(a, h);
      }
      lines.push(`${addr}:${h}`);
    }
    const sorted = <V>(m: Map<string, V>) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    const rest = {
      selfStakes: sorted(this.selfStakes),
      delegations: sorted(this.delegations).map(([d, vs]) => [d, sorted(vs)]),
      validators: sorted(this.validators),
      unbonding: this.unbonding,
      teams: sorted(this.teams),
    };
    const root = sha3Hex(`COGITO_STATE_V07|${lines.join('\n')}|${canonicalJson(rest)}`);
    if (!this.privatePools.size) return root;
    // Private pools, once there are any: each pool's size, last root and withdrawals, and every spent nullifier.
    const pools = [...this.privatePools.entries()].sort(([a], [b]) => a - b).map(([n, p]) => [n, p.leaves.length, p.roots.at(-1)?.root ?? null, p.withdrawn]);
    return sha3Hex(`${root}|COGITO_PRIVATE_V1|${canonicalJson(pools)}|${sha3Hex([...this.nullifiers.keys()].sort().join(''))}`);
  }

  // ---------- blocks ----------

  /**
   * Build, save and commit the next block. If saving fails this throws and the chain does not grow:
   * the block is held, and every later call only tries to save that same block again. It must be the
   * same one, because its transactions have already changed the state.
   */
  produceBlock(validator: KeyPair, timestamp = Date.now()): Block {
    if (this.unsaved) return this.commitUnsaved(this.unsaved);
    timestamp = Math.max(timestamp, this.tipTimestamp + 1);
    const height = this.height + 1;
    const included: Tx[] = [];
    const skippedSenders = new Set<string>();
    // Places left for mining answers and for the rest. Without batches they share the same places.
    const batched = answersBatched(height);
    let places = maxTxPerBlock(height);
    let answerPlaces = batched ? PARAMS.batching.maxAnswersPerBlock : 0;
    /** Senders with a transaction that did not fit: the ones after it must wait too, for the next block. */
    const waiting = new Set<string>();
    /** ML-DSA-87 signatures that may go into a Dovetail proof, with the key each must be checked with. */
    const foldable: { tx: Tx; key: string }[] = [];
    const version = proofVersion(height);
    const folding = getAggregator(version) !== null;
    let bytesLeft = feesCharged(height) ? PARAMS.fees.maxBlockBytes : Infinity;
    for (const tx of this.mempool) {
      if (places + answerPlaces === 0) break;
      if (skippedSenders.has(tx.from) || waiting.has(tx.from)) continue;
      const answer = batched && isAnswer(tx);
      if ((answer ? answerPlaces : places) === 0 || txFeeBytes(tx) > bytesLeft) {
        waiting.add(tx.from);
        continue;
      }
      // The key as it stands before the transaction: it may remove its own key.
      const key = folding && tx.alg === 'ML-DSA-87' && !answer ? this.signingKey(tx) : undefined;
      if (this.deviceLimitProblem(tx, timestamp) === null && this.processTx(tx, height, timestamp, true, this.verified.has(tx)) === null) {
        included.push(tx);
        if (bytesLeft !== Infinity) bytesLeft -= txFeeBytes(tx);
        if (key) foldable.push({ tx, key });
        if (answer) answerPlaces--;
        else places--;
      }
      else skippedSenders.add(tx.from);
    }
    const includedSet = new Set(included);
    this.setMempool(this.mempool.filter((t) => !includedSet.has(t) && !skippedSenders.has(t.from)));
    this.endOfBlock(height, timestamp);
    const folded = version === null ? null : this.foldSignatures(foldable, version);
    const txs = folded ? included.map((t) => (folded.covered.has(t) ? { ...t, signature: `@${hashOf(t)}` } : t)) : included;
    const carried = epochCarriedBy(height);
    const header = { height, prevHash: this.tipHash, timestamp, proposer: validator.address, txRoot: computeTxRoot(txs, height), stateRoot: this.stateRoot(height), ...(carried === null ? {} : { history: this.epochHistory(carried) }) };
    const bytes = headerBytes(header);
    const block: Block = { ...header, txs, hash: sha3Hex(bytes), signature: sign(validator.alg, validator.secretKey, bytes) };
    if (folded) {
      block.sigProof = folded.proof;
      block.sigProofVersion = version!;
      this.folded.set(height, [...folded.covered].map((t) => ({ hash: hashOf(t), signature: t.signature })));
      this.folded.delete(height - 1_000);
    }
    return this.commitUnsaved(block);
  }

  /**
   * One Dovetail proof for as many of these signatures as it can take, in block order. Null when there are too few to be
   * worth it, or the proof cannot be made (for instance a signature Dovetail cannot prove): the block then keeps them all.
   */
  private foldSignatures(foldable: { tx: Tx; key: string }[], version: number): { covered: Set<Tx>; proof: string } | null {
    const aggregator = getAggregator(version);
    if (!aggregator || foldable.length < PARAMS.dovetail.minSignatures) return null;
    const records: AggregateRecord[] = [];
    const signatures: Uint8Array[] = [];
    const lengths: number[] = [];
    const covered = new Set<Tx>();
    for (const { tx, key } of foldable) {
      if (records.length === MAX_RECORDS) break;
      if (key.length !== 2 * PUBLIC_KEY_BYTES['ML-DSA-87'] || tx.signature.length !== 2 * SIG_BYTES['ML-DSA-87']) continue;
      const message = signingBytes(tx);
      if (paddedMessageBytes([...lengths, message.length]) > MAX_TOTAL_MESSAGE_BYTES) continue;
      lengths.push(message.length);
      records.push({ publicKey: hexToBytes(key), message });
      signatures.push(hexToBytes(tx.signature));
      covered.add(tx);
    }
    if (records.length < PARAMS.dovetail.minSignatures) return null;
    try {
      const proof = aggregator.prove(padded(records), padded(signatures));
      return proof ? { covered, proof: bytesToHex(proof) } : null;
    } catch {
      return null;
    }
  }

  /** The original signatures this validator folded into block `height`'s proof, while it still has them (recent blocks only). */
  foldedSignatures(height: number): { hash: string; signature: string }[] | undefined {
    return this.folded.get(height);
  }

  /**
   * Are these the original signatures of `block`'s folded transactions? Each must give the transaction the very hash the block
   * names for it, and be valid for the key the chain holds for it now. The check that stands on its own, without Dovetail.
   */
  originalSignaturesProblem(block: Block, list: { hash: string; signature: string }[]): string | null {
    const byHash = new Map(list.map((e) => [e.hash, e.signature]));
    const folded = block.txs.filter(isAggregated);
    if (list.length !== folded.length) return `${list.length} signatures for ${folded.length} folded transactions`;
    for (const t of folded) {
      const signature = byHash.get(t.signature.slice(1));
      if (typeof signature !== 'string' || !/^[0-9a-f]+$/.test(signature)) return `no signature for ${t.signature.slice(1)}`;
      const original: Tx = { ...t, signature };
      if (txHash(original) !== t.signature.slice(1)) return `the signature for ${t.signature.slice(1)} does not give its hash`;
      const key = this.signingKey(original);
      if (!key || !verifyTxSignature(original, key)) return `the signature for ${t.signature.slice(1)} is not valid`;
    }
    return null;
  }

  /** The transactions of `block` whose signatures are in its Dovetail proof, after the rules on which may be. */
  private aggregatedIn(block: Block, height: number): Tx[] {
    const txs = block.txs.filter(isAggregated);
    if (block.sigProof === undefined && block.sigProofVersion === undefined && !txs.length) return [];
    if (!signaturesAggregated(height)) throw new Error(height > PARAMS.dovetail.untilHeight ? `signature proofs are switched off after block ${PARAMS.dovetail.untilHeight}` : `signature proofs are allowed only after block ${PARAMS.dovetail.fromHeight}`);
    if (block.sigProofVersion !== proofVersion(height)) throw new Error(`block ${height} must use Dovetail version ${proofVersion(height)} for its signature proof`);
    if (typeof block.sigProof !== 'string' || block.sigProof.length > 2 * 512 * 1024 || !/^(?:[0-9a-f]{2})+$/.test(block.sigProof)) throw new Error('bad signature proof');
    if (!txs.length || txs.length > MAX_RECORDS) throw new Error(`a signature proof covers 1 to ${MAX_RECORDS} transactions`);
    for (const t of txs) {
      if (t.alg !== 'ML-DSA-87') throw new Error('only ML-DSA-87 signatures can be in a signature proof');
      if (answersBatched(height) && isAnswer(t)) throw new Error('batched mining answers keep their own signatures');
    }
    if (!getAggregator(block.sigProofVersion)) throw new Error(`this node cannot check signature proofs: it needs the Dovetail program for version ${block.sigProofVersion} (docs/DOVETAIL.md)`);
    return txs;
  }

  private commitUnsaved(block: Block): Block {
    this.unsaved = block;
    this.store.append(block);
    this.unsaved = null;
    this.commitBlock(block);
    return block;
  }

  /** Apply a block from the validator (followers, and replay at start-up). All or nothing: if any
   *  check fails, or the block cannot be saved, state is restored exactly as it was. Replay passes atomic=false for speed, because a
   *  failure there stops the node anyway. */
  /**
   * Check a block against the current state and apply it. `opts.trusted` is only for a node re-loading
   * blocks it already checked in full and wrote itself: it skips the block signature and the state-root
   * comparison (the costly parts), keeping every other check and running every transaction. The caller
   * must still check a block now and then and the last one in full (see server.ts).
   * `opts.signaturesChecked` is for blocks whose signatures this node checked before saving them and then
   * stored apart: no signature is checked again.
   * `opts.stored` is for blocks that came from this chain's own store: they are not saved again.
   */
  applyBlock(block: Block, now = Date.now(), opts: { atomic?: boolean; trusted?: boolean; stored?: boolean; signaturesChecked?: boolean } = {}): void {
    const height = this.height + 1;
    if (block.height !== height) throw new Error(`expected height ${height}, got ${block.height}`);
    if (block.prevHash !== this.tipHash) throw new Error('prevHash mismatch');
    if (block.timestamp <= this.tipTimestamp) throw new Error('block timestamp must increase');
    if (block.timestamp > now + PARAMS.maxClockDriftMs) throw new Error('block timestamp is in the future');
    const v = this.genesis.validators.find((x) => x.address === block.proposer);
    if (!v) throw new Error('unknown proposer');
    const bytes = headerBytes(block);
    if (sha3Hex(bytes) !== block.hash) throw new Error('bad block hash');
    if (!opts.trusted && !opts.signaturesChecked && !verify(v.alg, v.publicKey, bytes, block.signature)) throw new Error('bad block signature');
    const crowded = tooMany(block.txs, height);
    if (crowded) throw new Error(crowded);
    const carried = epochCarriedBy(height);
    if (carried === null ? block.history !== undefined : block.history === undefined) throw new Error(carried === null ? `block ${height} must not carry a history root` : `block ${height} must carry the history root of epoch ${carried}`);
    // The root is worked out from the epoch's blocks; a node reloading blocks it checked itself takes the header's.
    if (carried !== null && !opts.trusted && canonicalJson(block.history) !== canonicalJson(this.epochHistory(carried))) throw new Error(`block ${height}: wrong history root for epoch ${carried}`);
    const aggregated = new Set(opts.signaturesChecked ? [] : this.aggregatedIn(block, height));
    // Old answers may come without their signatures, all of a block or none. txRoot still covers each answer, and the
    // hash that stands in for its signature, so nothing can be altered. That the miner signed it is then the word of
    // the validator that signed the block, and of every node that checked it in time.
    const unsigned = opts.signaturesChecked ? [] : block.txs.filter((t) => isAnswer(t) && SIGNATURE_GONE.test(t.signature));
    if (unsigned.length) {
      if (!answerSignaturesExpired(height, block.timestamp, now)) throw new Error('the signatures of recent mining answers are missing');
      if (unsigned.length !== block.txs.filter(isAnswer).length) throw new Error('some signatures of mining answers are missing');
      for (const t of unsigned) rememberTxHash(t, t.signature.slice(1));
    }
    const withoutSignature = new Set(unsigned);
    if (computeTxRoot(block.txs, height) !== block.txRoot) throw new Error('bad txRoot');
    const snap = opts.atomic === false ? null : this.snapshot();
    try {
      // Each signature in the proof counts as checked with the key the chain holds for it right then; the proof is checked
      // once all are known, and if it fails the whole block is undone.
      const records: AggregateRecord[] = [];
      for (const tx of block.txs) {
        if (aggregated.has(tx)) {
          const key = this.signingKey(tx);
          if (key?.length === 2 * PUBLIC_KEY_BYTES['ML-DSA-87']) {
            this.checkedWith.set(tx, key);
            records.push({ publicKey: hexToBytes(key), message: signingBytes(tx) });
          }
        }
        const err = this.processTx(tx, height, block.timestamp, true, opts.signaturesChecked || withoutSignature.has(tx));
        if (err) throw new Error(`invalid tx in block ${height}: ${err}`);
      }
      if (aggregated.size && (records.length !== aggregated.size || !getAggregator(block.sigProofVersion)!.verify(padded(records), hexToBytes(block.sigProof!)))) throw new Error(`bad signature proof in block ${height}`);
      this.endOfBlock(height, block.timestamp);
      if (!opts.trusted && this.stateRoot(height) !== block.stateRoot) throw new Error(`stateRoot mismatch at ${height}`);
      if (!opts.stored) this.store.append(block);
    } catch (e) {
      if (snap) this.restore(snap);
      for (const tx of aggregated) this.checkedWith.delete(tx);
      throw e;
    }
    const included = new Set(block.txs.map(hashOf));
    if (this.mempool.length) this.setMempool(this.mempool.filter((t) => !included.has(hashOf(t))));
    this.commitBlock(block);
  }

  /** Copy of everything a block can change, for all-or-nothing block application. */
  private snapshot() {
    // History is most of the state and only grows: finished rounds, ledger entries and transaction hashes are
    // never changed once written. Copying the lists that hold them is enough, and many times faster.
    const history = {
      rounds: new Map(this.rounds),
      accountTxs: new Map(Array.from(this.accountTxs, ([a, l]) => [a, l.slice()])),
      ledgers: new Map(Array.from(this.ledgers, ([a, l]) => [a, { carry: { ...l.carry }, entries: l.entries.slice() }])),
    };
    return Object.assign(history, structuredClone({
      accounts: this.accounts, commits: this.commits, reveals: this.reveals, miners: this.miners,
      agents: this.agents, names: this.names, referees: this.referees,
      referralFrom: this.referralFrom, referralCarry: this.referralCarry, burnedUnits: this.burnedUnits,
      selfStakes: this.selfStakes, delegations: this.delegations, validators: this.validators, unbonding: this.unbonding,
      teams: this.teams, memberTeam: this.memberTeam, heartbeats: this.heartbeats, minedUnits: this.minedUnits, stakeDay: this.stakeDay,
      storageProofs: this.storageProofs,
      privatePools: this.privatePools, nullifiers: this.nullifiers,
      otherSpending: this.otherSpending,
    }));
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
    put(this.selfStakes, s.selfStakes); put(this.delegations, s.delegations); put(this.validators, s.validators);
    put(this.teams, s.teams); put(this.memberTeam, s.memberTeam); put(this.heartbeats, s.heartbeats); put(this.minedUnits, s.minedUnits);
    put(this.storageProofs, s.storageProofs);
    put(this.privatePools, s.privatePools); put(this.nullifiers, s.nullifiers);
    put(this.otherSpending, s.otherSpending);
    this.unbonding = s.unbonding;
    this.stakeDay = s.stakeDay;
  }

  /** An account's storage proofs (PARAMS.storage): the last one's height, how many, and what they were paid. */
  storageStats(address: string): { lastHeight: number; count: number; paidUnits: number; pledge?: number } {
    return this.storageProofs.get(address) ?? { lastHeight: 0, count: 0, paidUnits: 0 };
  }

  /** What the header after epoch `epoch` carries, from its blocks. */
  private epochHistory(epoch: number): EpochHistory {
    return buildEpoch(epoch, this.epochBlocks.get(epoch) ?? []).history;
  }

  private commitBlock(block: Block): void {
    if (block.history) {
      this.epochs.push({ ...block.history, carriedAt: block.height });
      this.epochBlocks.delete(block.history.epoch);
    }
    const e = epochOf(block.height);
    if (e >= 0) {
      let list = this.epochBlocks.get(e);
      if (!list) this.epochBlocks.set(e, (list = []));
      list.push(blockHistoryBytes(block, hashOf));
    }
    block.txs.forEach((tx, index) => this.txIndex.set(hashOf(tx), { height: block.height, index }));
    this.tip = block;
    this.hashes.push(block.hash);
  }

  getBlock(height: number): Block | undefined {
    return this.store.block(height);
  }

  getTx(hash: string): { tx: Tx; height: number; timestamp: number } | null {
    const loc = this.txIndex.get(hash);
    if (!loc) return null;
    return { tx: this.store.tx(loc.height, loc.index)!, height: loc.height, timestamp: this.store.timestamp(loc.height)! };
  }

  liveMiners(rounds = 3) {
    const since = this.height - rounds * roundBlocks(this.height);
    return [...this.miners.values()].filter((m) => m.lastActiveHeight > since).sort((a, b) => b.lastActiveHeight - a.lastActiveHeight).map((m) => ({ ...m, name: this.primaryName(m.address) }));
  }

  /** Everyone on each list, best first; without `all`, the top 100 miners and top 50 referrers. */
  leaderboard(all = false) {
    const agents = [...this.agents.values()]
      .map(({ minerSet: _m, ...a }) => ({ ...a, solveRate: a.attempts ? a.solves / a.attempts : 0 }))
      .sort((a, b) => b.solves - a.solves || b.solveRate - a.solveRate);
    const withName = (m: MinerStats) => ({ ...m, streak: this.currentStreak(m), name: this.primaryName(m.address) });
    const miners = [...this.miners.values()].sort((a, b) => b.points - a.points || b.solves - a.solves).slice(0, all ? undefined : 100).map(withName);
    const referrers = [...this.miners.values()].filter((m) => m.directReferrals > 0).sort((a, b) => b.referralPoints - a.referralPoints || b.directReferrals - a.directReferrals).slice(0, all ? undefined : 50).map(withName);
    return { agents, miners, referrers };
  }

  /** Transactions in all blocks so far. */
  get txTotal(): number {
    return this.txIndex.size;
  }

  supplyUnits(): number {
    let s = 0;
    for (const a of this.accounts.values()) s += a.balance;
    return s + this.lockedUnits();
  }
}

export function isValidAddress(a: unknown): a is string {
  return isAddress(a);
}
