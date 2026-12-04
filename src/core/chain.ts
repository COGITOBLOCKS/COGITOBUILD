// The Cogito state machine: blocks, accounts, mining rounds and settlement.
//
// Mining ("proof of thought") works in rounds of PARAMS.roundBlocks blocks:
//   round k puzzle  = generated from the hash of block k*R (nobody knows it earlier)
//   commit window   = blocks k*R+1 .. (k+1)*R   miners post SHA3(answer|address|salt)
//   reveal window   = blocks (k+1)*R+1 .. (k+2)*R   miners reveal answer + salt
//   settlement      = end of block (k+2)*R: the round reward is split equally
//                     between every address whose revealed answer is correct.
// Commit-reveal means nobody can copy an answer they see in the mempool.

import { PARAMS } from './params.ts';
import { canonicalJson, isAddress, sha3Hex, sign, utf8ToBytes, verify, type KeyPair, type SigAlg } from './crypto.ts';
import { checkTxStateless, makeCommitment, normalizeAnswer, txHash, type AgentInfo, type Tx } from './tx.ts';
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

interface Account {
  balance: number;
  nonce: number;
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
  solvers: { address: string; agent: string }[];
  rewardEachUnits: number;
  settledAtHeight: number;
}

export interface MinerStats {
  address: string;
  solves: number;
  attempts: number;
  points: number;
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

  get tipHash(): string {
    return this.hashes[this.hashes.length - 1];
  }

  account(address: string): Account {
    let a = this.accounts.get(address);
    if (!a) {
      a = { balance: 0, nonce: 0 };
      this.accounts.set(address, a);
    }
    return a;
  }

  getAccount(address: string): Account & { pendingNonce: number } {
    const a = this.accounts.get(address) ?? { balance: 0, nonce: 0 };
    const pending = this.mempool.filter((t) => t.from === address).length;
    return { balance: a.balance, nonce: a.nonce, pendingNonce: a.nonce + pending };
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
    return seed ? generatePuzzle(seed) : null;
  }

  /** Mining status as seen by a miner about to submit into the next block. */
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

  /** Full validation of `tx` for inclusion in block `height`. Mutates state only if valid and `apply` is set. */
  private processTx(tx: Tx, height: number, apply: boolean): string | null {
    const err = checkTxStateless(tx);
    if (err) return err;
    const acct = this.accounts.get(tx.from) ?? { balance: 0, nonce: 0 };
    if (tx.nonce !== acct.nonce) return `bad nonce: expected ${acct.nonce}, got ${tx.nonce}`;
    const p = tx.payload;
    const hash = txHash(tx);

    if (p.type === 'transfer') {
      if (acct.balance < p.amount) return 'insufficient balance';
      if (!apply) return null;
      this.account(tx.from).balance -= p.amount;
      this.account(p.to).balance += p.amount;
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
      const correct = generatePuzzleWithAnswer(seed).plainAnswer === normalizeAnswer(p.answer);
      if (!this.reveals.has(p.round)) this.reveals.set(p.round, new Map());
      this.reveals.get(p.round)!.set(tx.from, { correct });
      this.minerStats(tx.from).lastActiveHeight = height;
    }
    this.account(tx.from).nonce++;
    return null;
  }

  /** Mempool admission. Validates against the next block. */
  submitTx(tx: Tx): { ok: true; hash: string } | { ok: false; error: string } {
    const hash = txHash(tx);
    if (this.txIndex.has(hash) || this.mempool.some((t) => txHash(t) === hash)) return { ok: false, error: 'duplicate tx' };
    const err = checkTxStateless(tx);
    if (err) return { ok: false, error: err };
    const pendingFromSender = this.mempool.filter((t) => t.from === tx.from);
    if (pendingFromSender.length >= PARAMS.maxPendingPerAccount) return { ok: false, error: 'too many pending txs from this account' };
    // Check against state as if the sender's pending txs were already applied (nonce ordering).
    const acct = this.getAccount(tx.from);
    if (tx.nonce !== acct.pendingNonce) return { ok: false, error: `bad nonce: expected ${acct.pendingNonce}` };
    if (pendingFromSender.length === 0) {
      const e = this.processTx(tx, this.height + 1, false);
      if (e) return { ok: false, error: e };
    } else if (tx.payload.type === 'transfer') {
      const spent = pendingFromSender.reduce((s, t) => s + (t.payload.type === 'transfer' ? t.payload.amount : 0), 0);
      if (acct.balance - spent < tx.payload.amount) return { ok: false, error: 'insufficient balance' };
    }
    this.mempool.push(tx);
    return { ok: true, hash };
  }

  // ---------- settlement ----------

  private settleIfDue(height: number): void {
    const R = PARAMS.roundBlocks;
    if (height % R !== 0 || height / R < 2) return;
    const round = height / R - 2;
    const commits = this.commits.get(round) ?? new Map<string, CommitRecord>();
    const reveals = this.reveals.get(round) ?? new Map<string, { correct: boolean }>();
    const solverAddrs = [...reveals.entries()].filter(([, r]) => r.correct).map(([a]) => a).sort();
    const rewardEach = solverAddrs.length ? Math.floor(PARAMS.roundRewardUnits / solverAddrs.length) : 0;
    const seed = this.puzzleSeed(round)!;
    const pz = generatePuzzle(seed);
    const solvers: RoundResult['solvers'] = [];
    for (const addr of solverAddrs) {
      this.account(addr).balance += rewardEach;
      const agent = agentLabel(commits.get(addr)?.agent);
      solvers.push({ address: addr, agent });
      const m = this.minerStats(addr);
      m.solves++;
      m.points += PARAMS.pointsPerSolve;
      if (m.firstSolveRound === null) {
        m.firstSolveRound = round;
        const solvedBefore = [...this.miners.values()].filter((x) => x.firstSolveRound !== null).length;
        m.genesisMiner = solvedBefore <= PARAMS.genesisMinerSlots;
      }
      this.agentStats(agent).solves++;
    }
    this.rounds.set(round, {
      round,
      puzzleKind: pz.kind,
      difficulty: pz.difficulty,
      commits: commits.size,
      reveals: reveals.size,
      solvers,
      rewardEachUnits: rewardEach,
      settledAtHeight: height,
    });
    // Free memory for settled rounds.
    this.commits.delete(round);
    this.reveals.delete(round);
  }

  private minerStats(address: string): MinerStats {
    let m = this.miners.get(address);
    if (!m) {
      m = { address, solves: 0, attempts: 0, points: 0, lastAgent: 'unknown agent', genesisMiner: false, firstSolveRound: null, lastActiveHeight: 0 };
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

  stateRoot(): string {
    const entries = [...this.accounts.entries()].filter(([, a]) => a.balance !== 0 || a.nonce !== 0).sort(([a], [b]) => (a < b ? -1 : 1));
    return sha3Hex(canonicalJson(entries));
  }

  // ---------- blocks ----------

  /** Validator: build, sign and apply the next block from the mempool. */
  produceBlock(validator: KeyPair, timestamp = Date.now()): Block {
    const height = this.height + 1;
    const included: Tx[] = [];
    const skippedSenders = new Set<string>();
    for (const tx of this.mempool) {
      if (included.length >= PARAMS.maxTxPerBlock) break;
      if (skippedSenders.has(tx.from)) continue; // later nonces would fail anyway
      if (this.processTx(tx, height, true) === null) included.push(tx);
      else skippedSenders.add(tx.from);
    }
    // Drop included txs and txs from senders whose earlier tx failed (they must resubmit).
    const includedHashes = new Set(included.map(txHash));
    this.mempool = this.mempool.filter((t) => !includedHashes.has(txHash(t)) && !skippedSenders.has(t.from));
    this.settleIfDue(height);
    const header = { height, prevHash: this.tipHash, timestamp, proposer: validator.address, txRoot: computeTxRoot(included), stateRoot: this.stateRoot() };
    const bytes = headerBytes(header);
    const block: Block = { ...header, txs: included, hash: sha3Hex(bytes), signature: sign(validator.alg, validator.secretKey, bytes) };
    this.commitBlock(block);
    return block;
  }

  /** Full node: verify and apply a block produced elsewhere (or replayed from disk). */
  applyBlock(block: Block): void {
    const height = this.height + 1;
    if (block.height !== height) throw new Error(`expected height ${height}, got ${block.height}`);
    if (block.prevHash !== this.tipHash) throw new Error('prevHash mismatch');
    const v = this.genesis.validators.find((x) => x.address === block.proposer);
    if (!v) throw new Error('unknown proposer');
    const bytes = headerBytes(block);
    if (sha3Hex(bytes) !== block.hash) throw new Error('bad block hash');
    if (!verify(v.alg, v.publicKey, bytes, block.signature)) throw new Error('bad block signature');
    if (computeTxRoot(block.txs) !== block.txRoot) throw new Error('bad txRoot');
    for (const tx of block.txs) {
      const err = this.processTx(tx, height, true);
      if (err) throw new Error(`invalid tx in block ${height}: ${err}`);
    }
    this.settleIfDue(height);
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

  getTx(hash: string): { tx: Tx; height: number } | null {
    const loc = this.txIndex.get(hash);
    if (!loc) return null;
    return { tx: this.blocks[loc.height - 1].txs[loc.index], height: loc.height };
  }

  /** Addresses that committed in the last `rounds` rounds. */
  liveMiners(rounds = 3): MinerStats[] {
    const R = PARAMS.roundBlocks;
    const since = this.height - rounds * R;
    return [...this.miners.values()].filter((m) => m.lastActiveHeight > since).sort((a, b) => b.lastActiveHeight - a.lastActiveHeight);
  }

  leaderboard() {
    const agents = [...this.agents.values()]
      .map(({ minerSet: _m, ...a }) => ({ ...a, solveRate: a.attempts ? a.solves / a.attempts : 0 }))
      .sort((a, b) => b.solves - a.solves || b.solveRate - a.solveRate);
    const miners = [...this.miners.values()].sort((a, b) => b.points - a.points || b.solves - a.solves).slice(0, 100);
    return { agents, miners };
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
