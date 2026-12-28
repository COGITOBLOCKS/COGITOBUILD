// Block time, round length and block size, before and after the upgrade height (PARAMS.upgrade.fromHeight).
//
// Up to and including that height a round is 2 blocks of 20 s; after it, 5 blocks of 8 s. A round lasts
// 40 s either way, so the time to answer, the rewards and the points do not change. Old blocks keep their
// old rules forever, so the saved chain replays exactly as it was made.
import { PARAMS } from './params.ts';

const after = (height: number) => height > PARAMS.upgrade.fromHeight;
/** First round under the new rules. fromHeight is the end of a round, so no round is cut in two. */
const firstNewRound = () => PARAMS.upgrade.fromHeight / PARAMS.roundBlocks;

export const upgraded = after;
export const blockTimeMs = (height: number): number => (after(height) ? PARAMS.upgrade.blockTimeMs : PARAMS.blockTimeMs);
export const roundBlocks = (height: number): number => (after(height) ? PARAMS.upgrade.roundBlocks : PARAMS.roundBlocks);
export const maxTxPerBlock = (height: number): number => (after(height) ? PARAMS.upgrade.maxTxPerBlock : PARAMS.maxTxPerBlock);
export const heartbeatMaxAgeBlocks = (height: number): number => (after(height) ? PARAMS.upgrade.heartbeatMaxAgeBlocks : PARAMS.heartbeatMaxAgeBlocks);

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
