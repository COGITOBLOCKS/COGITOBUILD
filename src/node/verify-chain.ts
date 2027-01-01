// Check a whole saved chain again, every signature and every Dovetail proof (src/tools/verify-proofs.ts).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DISCARD_BLOCKS } from '../core/block-store.ts';
import { Chain, type Genesis } from '../core/chain.ts';
import { openBlockFile } from './open-chain.ts';
import { isArchived } from './slim-file.ts';

export interface VerifyResult {
  height: number;
  /** Proofs checked, by Dovetail version. */
  proofs: Map<number, number>;
  /** Blocks whose signatures are in an archive: counted, not checked. */
  archived: number;
}

/** Throws at the first block that does not check, naming it. */
export function verifyChain(dataDir: string, progress: (height: number) => void = () => {}): VerifyResult {
  if (!existsSync(join(dataDir, 'genesis.json'))) throw new Error(`no chain in ${dataDir}`);
  const genesis = JSON.parse(readFileSync(join(dataDir, 'genesis.json'), 'utf8')) as Genesis;
  const chain = new Chain(genesis, DISCARD_BLOCKS);
  const file = openBlockFile(dataDir);
  const proofs = new Map<number, number>();
  let archived = 0;
  try {
    for (const block of file.load()) {
      const gone = isArchived(block.signature);
      if (gone) archived++;
      try {
        chain.applyBlock(block, Date.now(), { atomic: false, stored: true, signaturesChecked: gone });
      } catch (e) {
        throw new Error(`block ${block.height}: ${(e as Error).message}`);
      }
      if (block.sigProof && !gone) proofs.set(block.sigProofVersion ?? 0, (proofs.get(block.sigProofVersion ?? 0) ?? 0) + 1);
      if (block.height % 10_000 === 0) progress(block.height);
    }
  } finally {
    file.close();
  }
  return { height: chain.height, proofs, archived };
}
