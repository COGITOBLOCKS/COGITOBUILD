// Block time, round length and block size, before and after the upgrade height (PARAMS.upgrade.fromHeight) and the
// throughput height (PARAMS.throughput.fromHeight).
//
// Up to and including that height a round is 2 blocks of 20 s (40 s) and pays 100 COGITA; after it, 10 blocks
// of 8 s (80 s) and pays 200 COGITA, so the coins made per day stay the same. Old blocks keep their old rules
// forever, so the saved chain replays exactly as it was made.
import { NOT_SCHEDULED, PARAMS } from './params.ts';

const after = (height: number) => height > PARAMS.upgrade.fromHeight;

/** The rules a stretch of blocks follows: from genesis, after the upgrade, after the throughput change (PARAMS.throughput). */
interface Era {
  /** The era covers every block ABOVE this height. */
  from: number;
  /** Its first round: its first block opens that round's commit window. */
  firstRound: number;
  blockTimeMs: number;
  roundBlocks: number;
  maxTxPerBlock: number;
  heartbeatMaxAgeBlocks: number;
  roundRewardUnits: number;
  commitFeeUnits: number;
  joinedCommitFeeUnits: number;
}

function eras(): Era[] {
  const U = PARAMS.upgrade;
  const T = PARAMS.throughput;
  const base: Era = { from: 0, firstRound: 0, blockTimeMs: PARAMS.blockTimeMs, roundBlocks: PARAMS.roundBlocks, maxTxPerBlock: PARAMS.maxTxPerBlock, heartbeatMaxAgeBlocks: PARAMS.heartbeatMaxAgeBlocks, roundRewardUnits: PARAMS.roundRewardUnits, commitFeeUnits: 0, joinedCommitFeeUnits: 0 };
  const upgrade: Era = { ...U, from: U.fromHeight, firstRound: U.fromHeight / PARAMS.roundBlocks };
  const out = [base, upgrade];
  if (T.fromHeight > U.fromHeight) out.push({ ...T, from: T.fromHeight, firstRound: upgrade.firstRound + (T.fromHeight - U.fromHeight) / U.roundBlocks });
  return out;
}

/** Era of block `height`. */
function eraAt(height: number): Era {
  const list = eras();
  for (let i = list.length - 1; i > 0; i--) if (height > list[i].from) return list[i];
  return list[0];
}

/** Era of `round`. */
function eraOfRound(round: number): Era {
  const list = eras();
  for (let i = list.length - 1; i > 0; i--) if (round >= list[i].firstRound) return list[i];
  return list[0];
}

/** Are the heights in params.ts where they must be? Each change starts at the end of a round of the era before it. */
export function scheduleProblem(): string | null {
  const U = PARAMS.upgrade;
  const T = PARAMS.throughput;
  if (U.fromHeight % PARAMS.roundBlocks) return 'upgrade.fromHeight must be a multiple of roundBlocks';
  if (T.fromHeight < NOT_SCHEDULED && T.fromHeight <= U.fromHeight) return 'throughput.fromHeight must come after upgrade.fromHeight';
  if (T.fromHeight < NOT_SCHEDULED && (T.fromHeight - U.fromHeight) % U.roundBlocks) return 'throughput.fromHeight must be upgrade.fromHeight plus a multiple of upgrade.roundBlocks';
  return null;
}

export const upgraded = after;
/** May block `height` hold a Falcon-1024 mining key or a signature made with one? */
export const falconAllowed = (height: number): boolean => height > PARAMS.falcon.fromHeight && height <= PARAMS.falcon.untilHeight;
/** Does block `height` hold mining answers as a batch? See PARAMS.batching. */
export const answersBatched = (height: number): boolean => after(height) && height > PARAMS.batching.fromHeight;
/** May a block made at `timestamp` come without the signatures of its answers? */
export const answerSignaturesExpired = (height: number, timestamp: number, now: number): boolean => answersBatched(height) && timestamp < now - PARAMS.batching.keepSignaturesMs;
/** May block `height` carry a Dovetail proof in place of its ML-DSA-87 signatures? See PARAMS.dovetail. */
export const signaturesAggregated = (height: number): boolean => height > PARAMS.dovetail.fromHeight && height <= PARAMS.dovetail.untilHeight;
/** The Dovetail version block `height` must use for its proof (PARAMS.dovetail.versions), or null if none may. */
export function proofVersion(height: number): number | null {
  if (!signaturesAggregated(height)) return null;
  let v: number | null = null;
  for (const e of PARAMS.dovetail.versions) if (height > e.fromHeight) v = e.version;
  return v;
}
/** May block `height` hold private deposits and withdrawals? See PARAMS.privacy. */
export const privacyOn = (height: number): boolean => height > PARAMS.privacy.fromHeight;
/** Does block `height` charge a fee per byte and cap its bytes? See PARAMS.fees. */
export const feesCharged = (height: number): boolean => height > PARAMS.fees.fromHeight;
export const blockTimeMs = (height: number): number => eraAt(height).blockTimeMs;
export const roundBlocks = (height: number): number => eraAt(height).roundBlocks;
export const maxTxPerBlock = (height: number): number => eraAt(height).maxTxPerBlock;
export const heartbeatMaxAgeBlocks = (height: number): number => eraAt(height).heartbeatMaxAgeBlocks;
/** COGITA burned for an answer sealed on its own, and for one carried by the reveal before it, in block `height`. */
export const commitFeeUnits = (height: number): number => eraAt(height).commitFeeUnits;
export const joinedCommitFeeUnits = (height: number): number => eraAt(height).joinedCommitFeeUnits;

/** COGITA paid for `round`. It follows the round, not the block it settles in: old rounds pay the old reward. */
export const roundRewardUnits = (round: number): number => eraOfRound(round).roundRewardUnits;

/** Length of a round, for the rules block `height` follows. */
export const roundSeconds = (height: number): number => (blockTimeMs(height) * roundBlocks(height)) / 1000;

/** Round whose commit window contains block `height`. */
export function commitRoundAt(height: number): number {
  const e = eraAt(height);
  return e.firstRound + Math.floor((height - 1 - e.from) / e.roundBlocks);
}

/** The block whose hash seeds `round`'s puzzle: the last one before its commit window opens. */
export function seedHeight(round: number): number {
  const list = eras();
  let e = list[0];
  for (let i = list.length - 1; i > 0; i--) if (round > list[i].firstRound) { e = list[i]; break; }
  return e.from + (round - e.firstRound) * e.roundBlocks;
}

/** The round that settles at block `height` (its reveal window ends there), or null. */
export function settledRoundAt(height: number): number | null {
  const next = commitRoundAt(height + 1);
  return next >= 2 && seedHeight(next) === height ? next - 2 : null;
}
