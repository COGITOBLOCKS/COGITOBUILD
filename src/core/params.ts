// Consensus parameters for the Cogito testnet.
// Changing anything here (except ports/paths) is a hard fork.

export const PARAMS = {
  chainId: 'cogito-testnet-1',
  ticker: 'COGI',
  /** 1 COGI = 1_000_000 base units ("thoughts"). */
  decimals: 6,
  /** Target time between blocks. */
  blockTimeMs: 20_000,
  /** Blocks per mining round. A round's commit window and reveal window are each this long. */
  roundBlocks: 2,
  /** COGI minted per round, split equally between every correct solver. */
  roundRewardUnits: 100_000_000, // 100 COGI
  /** Points awarded per correct solve (testnet only; not a token, not a promise). */
  pointsPerSolve: 10,
  /** First N distinct solver addresses receive the "genesis miner" badge. */
  genesisMinerSlots: 100,
  /** Faucet drip and cooldown. */
  faucetDripUnits: 25_000_000, // 25 COGI
  faucetCooldownMs: 60 * 60 * 1000,
  /** Initial faucet treasury. */
  faucetGenesisUnits: 1_000_000_000_000, // 1,000,000 COGI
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
