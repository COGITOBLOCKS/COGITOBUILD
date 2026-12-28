// Convert a saved chain between blocks.jsonl (plain) and blocks.cog (packed, about half the size).
// Nothing is lost: every block is read back from the new file and compared with the original, byte for
// byte, before the new file takes over. The original is kept.
import { existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Block } from '../core/chain.ts';
import { BlockFile, NO_FLUSH, PackedBlockFile } from './block-file.ts';

export interface CompactResult {
  blocks: number;
  before: number;
  after: number;
  /** Where the original is now. */
  original: string;
}

export function convertChain(dataDir: string, to: 'packed' | 'plain'): CompactResult {
  const plain = join(dataDir, 'blocks.jsonl');
  const packed = join(dataDir, 'blocks.cog');
  const [from, target] = to === 'packed' ? [plain, packed] : [packed, plain];
  if (existsSync(target)) throw new Error(`${target} already exists`);
  if (!existsSync(from)) throw new Error(`there is no ${from}`);
  const working = `${target}.converting`;
  if (existsSync(working)) rmSync(working); // left by an earlier attempt of this tool
  const source = to === 'packed' ? new BlockFile(from) : new PackedBlockFile(from);
  const out = to === 'packed' ? new PackedBlockFile(working, NO_FLUSH) : new BlockFile(working, NO_FLUSH);
  try {
    for (const _ of out.load());
    let height = 0;
    let prev = '';
    for (const block of source.load()) {
      height++;
      if (height > 1 && block.prevHash !== prev) throw new Error(`block ${height} does not follow block ${height - 1}`);
      prev = block.hash;
      out.append(block);
      if (!out.text(height)!.equals(source.text(height)!)) throw new Error(`block ${height} did not survive the conversion`);
    }
    if (!height) throw new Error('there are no blocks to convert');
    out.flush();
  } finally {
    source.close();
    out.close();
  }
  // Read the finished file once more from the start, as the node will.
  const check = to === 'packed' ? new PackedBlockFile(working) : new BlockFile(working);
  let last: Block | undefined;
  try {
    for (const b of check.load()) last = b;
  } finally {
    check.close();
  }
  if (last?.height === undefined || last.height !== source.length) throw new Error('the new file is incomplete');
  const original = `${from}.original`;
  if (existsSync(original)) throw new Error(`${original} already exists; move it away first`);
  renameSync(from, original);
  renameSync(working, target);
  return { blocks: last.height, before: statSync(original).size, after: statSync(target).size, original };
}
