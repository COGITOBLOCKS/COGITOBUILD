// Store the saved chain in about half the space, losing nothing.
//
//   npx tsx src/tools/compact-chain.ts          blocks.jsonl -> blocks.cog
//   npx tsx src/tools/compact-chain.ts --slim   -> blocks.slim (about 3%) and signatures/ (older files can be archived)
//   npx tsx src/tools/compact-chain.ts --undo   back to blocks.jsonl (needs every signature file)
//
// Stop the node first. The data folder comes from COGITO_DATA (default ./data). It needs free space for
// the new file; the original is kept as <file>.original until you delete it. After this the node keeps
// writing in the packed form by itself. Node versions before this one can only read blocks.jsonl.
import { join } from 'node:path';
import { convertChain } from '../node/compact.ts';

const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
try {
  const r = convertChain(process.env.COGITO_DATA ?? join(process.cwd(), 'data'), process.argv.includes('--undo') ? 'plain' : process.argv.includes('--slim') ? 'slim' : 'packed');
  console.log(`${r.blocks} blocks, every byte checked: ${mb(r.before)} -> ${mb(r.after)}.\nThe original is ${r.original}. Delete it once the node runs well on the new file.`);
} catch (e) {
  console.error(`Not converted: ${(e as Error).message}\nYour saved chain was not changed.`);
  process.exit(1);
}
