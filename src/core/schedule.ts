// Block time, round length and block size, before and after the upgrade height (PARAMS.upgrade.fromHeight).
//
// Up to and including that height a round is 2 blocks of 20 s (40 s) and pays 100 COGITA; after it, 10 blocks
// of 8 s (80 s) and pays 200 COGITA, so the coins made per day stay the same. Old blocks keep their old rules
// forever, so the saved chain replays exactly as it was made.
import { PARAMS } from './params.ts';

const after = (height: number) => height > PARAMS.upgrade.fromHeight;
/** First round under the new rules. fromHeight is the end of a round, so no round is cut in two. */
const firstNewRound = () => PARAMS.upgrade.fromHeight / PARAMS.roundBlocks;

export const upgraded = after;
/** May block `height` hold a Falcon-1024 mining key or a signature made with one? */
export const falconAllowed = (height: number): boolean => height > PARAMS.falcon.fromHeight && height <= PARAMS.falcon.untilHeight;
/** Does block `height` hold mining answers as a batch? See PARAMS.batching. */
export const answersBatched = (height: number): boolean => after(height) && height > PARAMS.batching.fromHeight;
/** May a block made at `timestamp` come without the signatures of its answers? */
export const answerSignaturesExpired = (height: number, timestamp: number, now: number): boolean => answersBatched(height) && timestamp < now - PARAMS.batching.keepSignaturesMs;
/** May block `height` carry a Dovetail proof in place of its ML-DSA-87 signatures? See PARAMS.dovetail. */
export const signaturesAggregated = (height: number): boolean => height > PARAMS.dovetail.fromHeight;
export const blockTimeMs = (height: number): number => (after(height) ? PARAMS.upgrade.blockTimeMs : PARAMS.blockTimeMs);
export const roundBlocks = (height: number): number => (after(height) ? PARAMS.upgrade.roundBlocks : PARAMS.roundBlocks);
export const maxTxPerBlock = (height: number): number => (after(height) ? PARAMS.upgrade.maxTxPerBlock : PARAMS.maxTxPerBlock);
export const heartbeatMaxAgeBlocks = (height: number): number => (after(height) ? PARAMS.upgrade.heartbeatMaxAgeBlocks : PARAMS.heartbeatMaxAgeBlocks);

/** COGITA paid for `round`. It follows the round, not the block it settles in: old rounds pay the old reward. */
export const roundRewardUnits = (round: number): number => (round >= firstNewRound() ? PARAMS.upgrade.roundRewardUnits : PARAMS.roundRewardUnits);

/** Length of a round, for the rules block `height` follows. */
export const roundSeconds = (height: number): number => (blockTimeMs(height) * roundBlocks(height)) / 1000;

/** Round whose commit window contains block `height`. */
export function commitRoundAt(height: number): number {
  return after(height)
    ? firstNewRound() + Math.floor((height - 1 - PARAMS.upgrade.fromHeight) / PARAMS.upgrade.roundBlocks)
    : Math.floor((height - 1) / PARAMS.roundBlocks);
}

/** The block whose hash seeds `round`'s puzzle: the last one before its commit window opens. */
export function seedHeight(round: number): number {
  const first = firstNewRound();
  return round <= first ? round * PARAMS.roundBlocks : PARAMS.upgrade.fromHeight + (round - first) * PARAMS.upgrade.roundBlocks;
}

/** The round that settles at block `height` (its reveal window ends there), or null. */
export function settledRoundAt(height: number): number | null {
  const next = commitRoundAt(height + 1);
  return next >= 2 && seedHeight(next) === height ? next - 2 : null;
}
