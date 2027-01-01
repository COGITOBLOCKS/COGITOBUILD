// Consensus parameters for the Cogita testnet.
// Changing anything here (except ports/paths) is a hard fork.
//
// COGITO_DEV_FAST=1 switches to a local development chain ("cogito-devnet") with 1 s blocks
// and a short faucet cooldown, so integration tests run in seconds. It has its own chainId, so
// devnet transactions and blocks can never be replayed on (or mixed with) the testnet.

/** True when running the dev-only fast chain. Never set this on a public node. */
export const DEV_FAST = typeof process !== 'undefined' && process.env?.COGITO_DEV_FAST === '1';

/** A height that never comes. */
export const NOT_SCHEDULED = Number.MAX_SAFE_INTEGER - 1;

export const PARAMS = {
  chainId: DEV_FAST ? 'cogito-devnet' : 'cogito-testnet-1',
  ticker: 'COGITA',
  /** 1 COGITA = 1_000_000 base units ("thoughts"). */
  decimals: 6,
  /** Target time between blocks. */
  blockTimeMs: DEV_FAST ? 1_000 : 20_000,
  /** Blocks per mining round. A round's commit window and reveal window are each this long. */
  roundBlocks: 2,
  /** COGITA minted per round, split equally between every correct solver. */
  roundRewardUnits: 100_000_000, // 100 COGITA
  /** First round that uses puzzle generator v2 (adds unit conversion, code output, relationships).
   *  Earlier rounds keep v1 forever, so replaying old blocks gives identical puzzles. At 40 s per
   *  round, round 25,000 is ~11.5 days after genesis: time for every node to upgrade first. */
  puzzleV2FromRound: DEV_FAST ? 0 : 25_000,
  // ---- Season 1 points (testnet only; not a token; count toward the mainnet airdrop) ----
  /** Points per correct solve = pointsPerDifficulty × puzzle difficulty (1–3). */
  pointsPerDifficulty: 10,
  /** +5 per correct answer in a row, up to +25. A wrong answer, or skipping more than
   *  streakMaxGapRounds rounds (~2 min), ends the streak. */
  streakBonus: 5,
  streakMaxGapRounds: 3,
  streakBonusMax: 25,
  dailyPointsCap: 1_000,
  /** Referral share of a referee's mining points, per layer, in percent. Paid from a separate pool. */
  referralPercents: [10, 5, 2] as number[],
  referralDailyCap: 500,
  /** A referee counts once they have this many correct solves on this many different days. */
  referralActivationSolves: 10,
  referralActivationDays: 3,
  /** A referrer earns only if they solved a puzzle themselves within this window. */
  referrerActiveWindowMs: 7 * 24 * 60 * 60 * 1000,
  // ---- Cogita names (name.cog) ----
  nameMinLength: 3,
  nameMaxLength: 20,
  maxNamesPerAccount: 3,
  /** Names unlock after this many correct puzzle answers: you earn your name by thinking. */
  nameClaimMinSolves: 5,
  /** COGITA burned to claim a name, by length (shorter = scarcer = dearer). Discourages squatting. */
  namePriceUnits: { 3: 200_000_000, 4: 50_000_000, default: 10_000_000 } as Record<string, number>,
  reservedNames: [
    'cogito', 'cogitos', 'cog', 'cogi', 'cogita', 'admin', 'administrator', 'root', 'system', 'support', 'help', 'official', 'team', 'staff',
    'mod', 'moderator', 'security', 'faucet', 'validator', 'treasury', 'foundation', 'wallet', 'explorer', 'node', 'mainnet',
    'testnet', 'devnet', 'airdrop', 'rewards', 'points', 'referral', 'claude', 'anthropic', 'openai', 'chatgpt', 'gemini', 'google',
    'nsa', 'nist', 'null', 'undefined', 'test', 'www', 'api', 'mail', 'dev',
  ] as string[],
  // ---- keys ----
  maxKeysPerAccount: 16,
  /** Block timestamps may run at most this far ahead of a node's clock. */
  maxClockDriftMs: 15_000,
  /** First N distinct solver addresses receive the "genesis miner" badge. */
  genesisMinerSlots: 100,
  /** Season 1 points and the Genesis Miner badge count only for accounts holding at least this much
   *  at commit time (anti-Sybil: free throwaway accounts can still win a share of the round reward,
   *  but not points or badges). Derived stats only: not in stateRoot, so no reset is needed. */
  minMiningStakeUnits: 1_000_000, // 1 COGITA
  /** Faucet drip and cooldown. */
  faucetDripUnits: 25_000_000, // 25 COGITA
  faucetCooldownMs: DEV_FAST ? 2_000 : 60 * 60 * 1000,
  /** Initial faucet treasury. */
  faucetGenesisUnits: 1_000_000_000_000, // 1,000,000 COGITA
  // ---- staking, delegation and testnet validators (v0.6) ----
  /** Smallest stake, delegation or unstake. */
  minStakeUnits: 1_000_000, // 1 COGITA
  /** Locked by validator_register as the validator's own bond. */
  validatorBondUnits: 50_000_000_000, // 50,000 COGITA
  /** Unstaked coins (and an exiting validator's bond) unlock this long after the unstake. */
  unbondingMs: 7 * 24 * 60 * 60 * 1000,
  /** A validator node proves it is online and synced by signing a heartbeat at most this often. */
  heartbeatMinIntervalMs: 25 * 60 * 1000,
  /** Heartbeats expected per day (one every 30 minutes); uptime = heartbeats that day ÷ this, at most 100%. */
  heartbeatsPerDay: 48,
  /** A heartbeat must name a block hash from at most this many blocks ago. */
  heartbeatMaxAgeBlocks: 30,
  // Staking points (derived, not consensus): credited once a day at the first block of the next UTC day.
  /** Points per 100 eligible COGITA staked per day. Only coins earned by mining count as eligible. */
  stakingPointsPer100: 1,
  /** +10% per full week a stake has been held, up to +50%. */
  stakingLoyaltyPercentPerWeek: 10,
  stakingLoyaltyMaxPercent: 50,
  stakingDailyCap: 300,
  /** A delegation earns only on days its validator had at least this uptime (percent). */
  validatorMinUptimePercent: 80,
  /** Daily points for a validator with the minimum uptime. */
  validatorDailyPoints: 100,
  /** Validators also earn this share of their delegators' staking points, from a separate pool. */
  validatorCommissionPercent: 10,
  validatorMonikerMax: 32,
  // ---- quests (derived points, once each; count after questMinSolves correct answers) ----
  questMinSolves: 5,
  quests: {
    first_send: 20, first_stake: 50, delegate: 30, name: 50, team: 20, streak_week: 100, invite: 100, validator: 200,
  } as Record<string, number>,
  maxTxPerBlock: 500,
  /**
   * Faster, smaller blocks for every block ABOVE fromHeight (see schedule.ts). Every node must run this
   * version before that height. fromHeight must be a multiple of roundBlocks. Never change it once reached.
   * Also from there: a reveal may carry the sealed answer for the next round, one signature for both.
   * Longer rounds, a mining fee and a minimum balance keep the number of transactions, and so the size of
   * the chain, down. A round pays twice as much because it lasts twice as long: the daily total is the same.
   */
  upgrade: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_UPGRADE_HEIGHT || Number.MAX_SAFE_INTEGER - 1) : 103_596,
    blockTimeMs: DEV_FAST ? 400 : 8_000,
    roundBlocks: 10,
    maxTxPerBlock: 200,
    heartbeatMaxAgeBlocks: 75,
    roundRewardUnits: 200_000_000, // 200 COGITA
    /** Burned for each sealed answer: on its own, or carried by the reveal of the previous one. */
    commitFeeUnits: 400_000, // 0.4 COGITA
    joinedCommitFeeUnits: 100_000, // 0.1 COGITA
    /** An account needs this much, in the wallet and staked together, to seal an answer. */
    minHoldingUnits: 20_000_000, // 20 COGITA
    /** At most this many active validators. */
    maxValidators: 20,
    /** A validator with no heartbeat for this many blocks is removed: 2 days of 8 s blocks. Counted in blocks,
     *  not hours, so a pause of the chain itself never removes anyone. */
    validatorMaxSilentBlocks: 21_600,
  },
  /**
   * More transactions and shorter rounds, for every block ABOVE fromHeight (see schedule.ts). Off: NOT_SCHEDULED. Blocks stay
   * 8 s; a round is 3 blocks (24 s: the nearest whole number of 8 s blocks to 20 s) and pays in proportion, so the coins made
   * per day stay the same, and so does the mining fee per day. fromHeight must be at the end of a round of the upgrade above:
   * upgrade.fromHeight plus a multiple of upgrade.roundBlocks. Every node must run the new numbers first; never change it once reached.
   */
  throughput: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_THROUGHPUT_HEIGHT || NOT_SCHEDULED) : NOT_SCHEDULED,
    blockTimeMs: DEV_FAST ? 400 : 8_000,
    roundBlocks: 3,
    maxTxPerBlock: 2_500,
    heartbeatMaxAgeBlocks: 75,
    roundRewardUnits: 60_000_000, // 60 COGITA: 200 × 24 s / 80 s
    commitFeeUnits: 120_000, // 0.12 COGITA
    joinedCommitFeeUnits: 30_000, // 0.03 COGITA
  },
  /**
   * A fee per byte and a byte cap per block, for every block ABOVE fromHeight. Off: NOT_SCHEDULED. A transaction's bytes are
   * everything in it but its signature (txFeeBytes in tx.ts), so the first one an account sends pays for its 2.6 KB public
   * key, and later ones, which only name the key, pay for little. The fee is burned. Receiving costs nothing, and an account
   * needs no deposit. Memos are counted in bytes from then on. Every node must run the new numbers first.
   */
  fees: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_FEES_HEIGHT || NOT_SCHEDULED) : 124_948, // with Dovetail and batching, so fees are seen working before private transfers
    unitsPerByte: 5, // a plain transfer of ~500 bytes: 0.0025 COGITA; the first, with its public key: ~0.03
    maxBlockBytes: 2_000_000,
    maxMemoBytes: 64,
  },
  /**
   * The miner history store (src/core/history.ts), for every block ABOVE fromHeight. Off: NOT_SCHEDULED. Each epoch's blocks
   * become erasure-coded pieces (any half rebuilds them); the block after an epoch carries their Merkle root; an address keeps
   * about holdPercent of the pieces and may prove it once every proofEveryBlocks, for rewardUnits. It is an optional role:
   * mining answers never need it. Until rewardFromHeight, proofs are checked and counted but not paid (the trial weeks).
   * Every node must run the new numbers first; never change fromHeight or the sizes once reached.
   */
  storage: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_STORAGE_HEIGHT || NOT_SCHEDULED) : 168_148, // with private transfers: about 2027-01-06 20:00 UTC
    epochBlocks: DEV_FAST ? 20 : 10_800, // a day of 8 s blocks
    dataPieces: 16, // and 16 parity pieces: 32 an epoch
    sliceBytes: 256,
    holdPercent: DEV_FAST ? Number(process.env.COGITO_DEV_STORAGE_HOLD || 1) : 1,
    slicesPerProof: 4,
    proofEveryBlocks: DEV_FAST ? 5 : 75, // 10 minutes of 8 s blocks
    /** A proof answers the challenge of one of the last this many blocks. */
    challengeMaxAgeBlocks: 5,
    rewardUnits: 1_000_000, // 1 COGITA a proof
    rewardFromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_STORAGE_REWARD_HEIGHT || NOT_SCHEDULED) : NOT_SCHEDULED,
    /**
     * Shared storage as a mining rule (docs/STORAGE-RULE.md). A storage proof may carry a pledge of minBytes to maxBytes; the
     * account then keeps fillPercent of it in pieces (keptFraction in history.ts). For every block ABOVE ruleFromHeight, a
     * mining answer (a commit, or a reveal that carries the next one) is accepted only from an account whose last storage
     * proof carried a pledge and is at most proofValidBlocks old. Never change ruleFromHeight once reached.
     */
    pledge: {
      minBytes: 100_000_000, // 100 MB
      maxBytes: 2_000_000_000, // 2 GB
      fillPercent: 70,
      ruleFromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_STORAGE_RULE_HEIGHT || NOT_SCHEDULED) : 200_548, // about 2027-01-09 20:00 UTC (Jan 10, 12 AM in Dubai)
      proofValidBlocks: DEV_FAST ? 30 : 450, // an hour of 8 s blocks
    },
  },
  /**
   * Private transfers (src/core/private.ts, docs/PRIVATE-TRANSFERS.md), for every block ABOVE fromHeight. Off: NOT_SCHEDULED. Fixed-amount
   * pools; a withdrawal proves with a Plonky3 STARK that it owns some deposit, without saying which, and must use a tree root
   * at least minDelayBlocks old. They cost more only through the fee per byte (PARAMS.fees): a proof is about 220 KB.
   * Every node needs the private-pool program (native/private) built from `revision`. Unaudited: testnet only.
   */
  privacy: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_PRIVACY_HEIGHT || NOT_SCHEDULED) : 168_148, // about 2027-01-06 20:00 UTC (Jan 7, 12 AM in Dubai)
    poolUnits: [10_000_000, 100_000_000, 1_000_000_000] as number[], // 10, 100 and 1,000 COGITA
    minDelayBlocks: DEV_FAST ? 3 : 450, // an hour of 8 s blocks
    /** How many of a pool's newest roots a withdrawal may name (once they are old enough). */
    rootsKept: 1_000,
    /** A deposit may carry its note sealed for a viewing key, up to this many bytes. */
    maxNoteBytes: 1_300,
    maxProofBytes: 400_000,
    /** The Plonky3 commit the private-pool program is built from. */
    revision: '0d803737b681774186cd283b1fd2d8e493655c82',
  },
  maxPendingPerAccount: 8,
  /**
   * Crypto agility: every key, address and signature carries an algorithm tag.
   * Retiring a scheme = removing it from this list in a coordinated upgrade.
   */
  allowedSignatureAlgs: ['ML-DSA-87', 'ML-DSA-65'] as string[],
  /**
   * Falcon-1024 mining keys (1,280-byte signatures instead of 4,627), for every block ABOVE fromHeight.
   * To go back to ML-DSA-87, set untilHeight: no block above it may use Falcon. Blocks in between stay valid,
   * so never change fromHeight, or untilHeight, once reached. NOT_SCHEDULED means it is not planned.
   * Every node must run the new numbers before the height. After a change: npm run build:signatures.
   */
  falcon: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_FALCON_HEIGHT || NOT_SCHEDULED) : NOT_SCHEDULED,
    untilHeight: DEV_FAST ? Number(process.env.COGITO_DEV_FALCON_UNTIL || NOT_SCHEDULED) : NOT_SCHEDULED,
  },
  /**
   * Batched mining answers, for every block ABOVE fromHeight (and never before upgrade.fromHeight). Answers
   * (commits and reveals) get their own places in a block, apart from the other transactions, and txRoot covers
   * each one without its signature too, so that signature can be deleted once it is keepSignaturesMs old.
   * Until then every node must have it and check it. Every node must run the new numbers before the height;
   * never change fromHeight once reached.
   */
  batching: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_BATCH_HEIGHT || NOT_SCHEDULED) : 124_948, // about 2027-01-02 20:00 UTC (Jan 3, 12 AM in Dubai)
    maxAnswersPerBlock: 1_000,
    keepSignaturesMs: 7 * 24 * 60 * 60_000,
  },
  /**
   * Dovetail signature aggregation, for every block ABOVE fromHeight. Off: NOT_SCHEDULED. The validator may fold the
   * ML-DSA-87 signatures of a block into one proof (src/core/aggregate.ts, docs/DOVETAIL.md); each transaction then keeps
   * only "@" and its hash in place of its signature. Every node needs the Dovetail program to check such blocks, and must
   * run the new numbers before the height. Never change fromHeight once reached. Unaudited research code: testnet only.
   */
  dovetail: {
    fromHeight: DEV_FAST ? Number(process.env.COGITO_DEV_DOVETAIL_HEIGHT || NOT_SCHEDULED) : 124_948, // with batching: about 2027-01-02 20:00 UTC
    /** No block ABOVE this height may carry a proof: the way back to plain signatures. Set it at an announced height. */
    untilHeight: DEV_FAST ? Number(process.env.COGITO_DEV_DOVETAIL_UNTIL || NOT_SCHEDULED) : NOT_SCHEDULED,
    /** How long the validator, and nodes set to keep them (COGITO_KEEP_ORIGINAL_SIGNATURES=1), keep the original signatures of
     *  folded transactions, so each one can still be checked on its own while Dovetail is unaudited. Node policy, not a block rule. */
    keepOriginalSignaturesMs: 60 * 60_000,
    /** A block folds its signatures only when it has at least this many: below it, one proof is bigger than they are. */
    minSignatures: 25,
    /**
     * Which Dovetail a block's proof is made with: each entry from the block above its fromHeight, and a block must name the
     * version of its height in sigProofVersion. A new version is added here at an announced height, never in place of an
     * old one, and every node keeps every version's program, so old blocks still check. revision pins the exact Dovetail code
     * (its git commit); the node refuses a program built from anything else.
     */
    versions: [
      { version: 1, fromHeight: 0, revision: 'fe0def4a40b4dd5c42de56b6b4d7df32be4491d1' },
    ] as { version: number; fromHeight: number; revision: string }[],
  },
} as const;

export const UNIT = 10 ** PARAMS.decimals;

export function formatCogi(units: number): string {
  return (units / UNIT).toLocaleString('en-US', { maximumFractionDigits: PARAMS.decimals });
}
