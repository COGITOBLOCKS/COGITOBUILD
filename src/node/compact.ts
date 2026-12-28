// Convert a saved chain between its three forms: blocks.jsonl (plain), blocks.cog (packed, about half the
// size) and blocks.slim with signatures/ (see slim-file.ts). Nothing is lost: every block is read back
// from the new files and compared with the original, byte for byte, before they take over. The original
// is kept.
import { existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Block } from '../core/chain.ts';
import { NO_FLUSH } from './block-file.ts';
import { chainForm, FORMS, openForm, type Form } from './open-chain.ts';

export interface CompactResult {
  blocks: number;
  before: number;
  after: number;
  /** Where the original is now. */
  original: string;
}

export function convertChain(dataDir: string, to: Form): CompactResult {
  const form = chainForm(dataDir);
  if (form === to) throw new Error(`${dataDir} already has ${FORMS[to]}`);
  const from = join(dataDir, FORMS[form]);
  const target = join(dataDir, FORMS[to]);
  if (!existsSync(from)) throw new Error(`there is no ${from}`);
  const suffix = '.converting';
  // Left by an earlier attempt of this tool.
  for (const f of [`${target}${suffix}`, join(dataDir, `signatures${suffix}`)]) rmSync(f, { recursive: true, force: true });
  const signatures = join(dataDir, 'signatures');
  if (to === 'slim' && existsSync(signatures)) throw new Error(`${signatures} already exists; move it away first`);
  const original = `${from}.original`;
  if (existsSync(original)) throw new Error(`${original} already exists; move it away first`);
  const source = openForm(dataDir, form);
  const out = openForm(dataDir, to, NO_FLUSH, suffix);
  try {
    for (const _ of out.load());
    let height = 0;
    let prev = '';
    for (const { hash, prevHash } of source.load()) {
      height++;
      if (height > 1 && prevHash !== prev) throw new Error(`block ${height} does not follow block ${height - 1}`);
      prev = hash;
      const text = source.text(height);
      if (!text) throw new Error(`the signatures of block ${height} are archived: put them back into ${signatures} first`);
      out.append(JSON.parse(text.toString('utf8')) as Block);
      if (!out.text(height)?.equals(text)) throw new Error(`block ${height} did not survive the conversion`);
    }
    if (!height) throw new Error('there are no blocks to convert');
    out.flush();
  } finally {
    source.close();
    out.close();
  }
  // Read the finished file once more from the start, as the node will.
  const check = openForm(dataDir, to, undefined, suffix);
  let last: Block | undefined;
  try {
    for (const b of check.load()) last = b;
    if (last?.height !== source.length || !check.text(last.height)) throw new Error('the new file is incomplete');
  } finally {
    check.close();
  }
  if (to === 'slim') renameSync(`${signatures}${suffix}`, signatures);
  // In this order a stop in between leaves both files, and the node then refuses to start. The other way
  // round it would find no chain and begin a new one.
  renameSync(`${target}${suffix}`, target);
  renameSync(from, original);
  return { blocks: last.height, before: statSync(original).size, after: statSync(target).size, original };
}
