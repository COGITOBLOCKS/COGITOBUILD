// Repair a saved chain with missing or damaged blocks, without losing any history.
//
//   npx tsx src/tools/repair-chain.ts --from https://<a node that has the blocks>
//
// Stop the node first. The data folder comes from COGITO_DATA (default ./data). The old file is kept
// next to the new one. Without --from it can only drop damage at the end of the file; on the validator,
// always use --from if any follower exists, or it could build a second version of blocks others have.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Genesis } from '../core/chain.ts';
import '../core/native-sha3.ts'; // OpenSSL SHA3-256: same hashes, much faster replay
import { peerSource, repairChain } from '../node/repair.ts';

const DATA = process.env.COGITO_DATA ?? join(process.cwd(), 'data');
const i = process.argv.indexOf('--from');
const from = i > 0 ? process.argv[i + 1] : undefined;
if (i > 0 && !/^https?:\/\//.test(from ?? '')) {
  console.error('--from needs the address of a node, such as https://node.example.com');
  process.exit(1);
}
if (existsSync(join(DATA, 'blocks.slim'))) {
  console.error('This tool cannot rebuild blocks.slim. Put back blocks.slim and the signatures folder from your newest backup or disk snapshot.');
  process.exit(1);
}
const packed = join(DATA, 'blocks.cog');
const file = existsSync(packed) ? packed : join(DATA, 'blocks.jsonl');
if (!existsSync(file) || !existsSync(join(DATA, 'genesis.json'))) {
  console.error(`No chain in ${DATA} (needs genesis.json and blocks.jsonl or blocks.cog). Set COGITO_DATA.`);
  process.exit(1);
}
try {
  const genesis = JSON.parse(readFileSync(join(DATA, 'genesis.json'), 'utf8')) as Genesis;
  const r = await repairChain(genesis, file, from ? await peerSource(from, genesis) : null, console.log);
  console.log(`Repaired: ${r.height} blocks (${r.fetched} from the other node, ${r.skipped} unusable lines dropped).\nThe old file is ${r.backup}\nYou can start the node now.`);
  if (!from && r.skipped) console.log('Warning: if this is the validator and a follower has later blocks, run this again with --from that follower before starting.');
} catch (e) {
  console.error(`Not repaired: ${(e as Error).message}\nYour saved chain was not changed.`);
  process.exit(1);
}
