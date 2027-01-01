// The upgrades this version of the node schedules, in one list: what starts, at which block, what every node needs
// for it, and the words the node's log, /api/status and the website show. The heights live in params.ts; this file
// only reads them.
import { NOT_SCHEDULED, PARAMS } from './params.ts';

export interface PlannedUpgrade {
  id: 'dovetail-batching' | 'privacy';
  title: string;
  /** The last block under the old rules: the upgrade applies to every block ABOVE it. */
  fromHeight: number;
  /** The date the height was picked for (UTC), so a reader can see how far the chain has drifted from it. */
  plannedFor: string;
  summary: string;
  /** What every node must have before the height, besides this version. */
  needs: string[];
}

/** The node version that carries these heights. A node older than this does not know them and stops at the first one. */
export const UPGRADE_RELEASE = '0.7.0';

export function plannedUpgrades(): PlannedUpgrade[] {
  const list: PlannedUpgrade[] = [];
  const first = Math.min(PARAMS.dovetail.fromHeight, PARAMS.batching.fromHeight, PARAMS.fees.fromHeight);
  if (first < NOT_SCHEDULED) {
    list.push({
      id: 'dovetail-batching',
      title: 'Dovetail signature proofs, batched mining answers and the fee per byte',
      fromHeight: first,
      plannedFor: '2027-01-02T20:00:00Z',
      summary:
        'The validator folds the ML-DSA-87 signatures of a busy block into one Dovetail proof, and mining answers get their own place in each block so their signatures can be dropped after 7 days. Every transaction burns a fee for its bytes: about 0.002 COGITA for a plain transfer.',
      needs: ['the Dovetail program (native/dovetail), built from the pinned commit'],
    });
  }
  if (PARAMS.privacy.fromHeight < NOT_SCHEDULED) {
    list.push({
      id: 'privacy',
      title: 'Private transfers with Plonky3 proofs',
      fromHeight: PARAMS.privacy.fromHeight,
      plannedFor: '2027-01-06T20:00:00Z',
      summary:
        'Pools of 10, 100 and 1,000 COGITA: a withdrawal proves with a Plonky3 STARK that it owns one of the deposits, without saying which.',
      needs: ['the private-pool program (native/private), built from the pinned Plonky3 commit'],
    });
  }
  return list.sort((a, b) => a.fromHeight - b.fromHeight);
}

export interface UpgradeState extends PlannedUpgrade {
  /** True once blocks above fromHeight are being made: the upgrade is live. */
  live: boolean;
  /** Blocks still to come under the old rules (0 once live). */
  blocksLeft: number;
}

/** Where each upgrade stands when the chain's newest block is `height`. */
export function upgradeStates(height: number): UpgradeState[] {
  return plannedUpgrades().map((u) => ({ ...u, live: height >= u.fromHeight, blocksLeft: Math.max(0, u.fromHeight - height) }));
}

/** a < b for versions like 0.6.0 and 0.7.0 (numbers only; anything else compares equal). */
export function olderVersion(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  if ([...pa, ...pb].some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

function hours(ms: number): string {
  const h = ms / 3_600_000;
  return h >= 48 ? `about ${Math.round(h / 24)} days` : h >= 1 ? `about ${Math.round(h)} hours` : `about ${Math.max(1, Math.round(ms / 60_000))} minutes`;
}

/**
 * One line for the node's log about an upgrade still to come, or null when it is live. `blockMs` is the block time;
 * the estimate assumes every block comes on time, so a pause of the chain makes the real start later, never earlier.
 */
export function upgradeLogLine(u: UpgradeState, blockMs: number, ready: boolean): string | null {
  if (u.live) return null;
  const when = hours(u.blocksLeft * blockMs);
  return `upgrade: ${u.title} start after block ${u.fromHeight}, in ${u.blocksLeft} blocks (${when} at ${blockMs / 1000} s a block). ${
    ready ? 'This node is ready.' : `This node is NOT ready: it needs ${u.needs.join(' and ')}.`
  }`;
}

/** Should the log repeat the countdown at `height`? Once an hour of 8 s blocks, and every 25 blocks in the last 450. */
export function remindAt(height: number, u: UpgradeState): boolean {
  if (u.live) return false;
  return u.blocksLeft <= 450 ? u.blocksLeft % 25 === 0 : u.blocksLeft % 450 === 0;
}
