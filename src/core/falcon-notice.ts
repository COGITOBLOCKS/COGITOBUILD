// What the site and the docs say about Falcon-1024 mining keys. The only place these words are written:
// the node reports them in /api/status and every page shows what it reports, so the message changes at the
// block itself. The docs get theirs from scripts/signature-docs.ts.
import { NOT_SCHEDULED, PARAMS } from './params.ts';

export type FalconPhase = 'off' | 'scheduled' | 'active' | 'returning' | 'returned';

export interface FalconNotice { headline: string; text: string }

const n = (height: number) => height.toLocaleString('en-US');

/** `height` is the next block. */
export function falconPhase(height: number, { fromHeight, untilHeight }: { fromHeight: number; untilHeight: number } = PARAMS.falcon): FalconPhase {
  if (fromHeight >= NOT_SCHEDULED) return 'off';
  if (height <= fromHeight) return 'scheduled';
  if (untilHeight >= NOT_SCHEDULED) return 'active';
  return height <= untilHeight ? 'returning' : 'returned';
}

export function falconNotice(height: number, plan: { fromHeight: number; untilHeight: number } = PARAMS.falcon): FalconNotice | null {
  const from = n(plan.fromHeight);
  const until = n(plan.untilHeight);
  switch (falconPhase(height, plan)) {
    case 'off': return null;
    case 'scheduled': return {
      headline: `Mining signatures start moving to Falcon-1024 at block ${from}`,
      text: 'Accounts, payments and blocks stay on ML-DSA-87. If we meet problems, mining goes back to ML-DSA-87.',
    };
    case 'active': return {
      headline: `The move to Falcon-1024 mining signatures started at block ${from}`,
      text: 'New hosted mining keys sign with 1,280 bytes instead of 4,627. Accounts, payments and blocks stay on ML-DSA-87. If we meet problems, mining goes back to ML-DSA-87.',
    };
    case 'returning': return {
      headline: `Mining signatures go back to ML-DSA-87 after block ${until}`,
      text: 'If your mining key uses Falcon-1024, open your wallet or the mining page to renew it. Coins, points and names are not affected.',
    };
    case 'returned': return {
      headline: `Mining signatures are back on ML-DSA-87 since block ${until}`,
      text: 'If mining stopped, open your wallet or the mining page to renew your key. Coins, points and names are not affected.',
    };
  }
}
