// Consensus parameters for the Cogito testnet.
// Changing anything here (except ports/paths) is a hard fork.
//
// COGITO_DEV_FAST=1 switches to a local development chain ("cogito-devnet") with 1 s blocks
// and a short faucet cooldown, so integration tests run in seconds. It has its own chainId, so
// devnet transactions and blocks can never be replayed on (or mixed with) the testnet.

/** True when running the dev-only fast chain. Never set this on a public node. */
export const DEV_FAST = typeof process !== 'undefined' && process.env?.COGITO_DEV_FAST === '1';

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
  // ---- Season 1 points (testnet only; not a token, not a promise) ----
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
  // ---- Cogito names (name.cog) ----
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
  maxTxPerBlock: 500,
  maxPendingPerAccount: 8,
  /**
   * Crypto agility: every key, address and signature carries an algorithm tag.
   * Retiring a scheme = removing it from this list in a coordinated upgrade.
   */
  allowedSignatureAlgs: ['ML-DSA-87', 'ML-DSA-65'] as string[],
} as const;

export const UNIT = 10 ** PARAMS.decimals;

export function formatCogi(units: number): string {
  return (units / UNIT).toLocaleString('en-US', { maximumFractionDigits: PARAMS.decimals });
}
