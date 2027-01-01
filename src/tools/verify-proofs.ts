// Check the whole saved chain again, every signature and every Dovetail proof, with the programs this node has.
//
//   npx tsx src/tools/verify-proofs.ts
//
// Run it before any change to PARAMS.dovetail (a new version, untilHeight): with the new build in place, every old block
// must still check. The data folder comes from COGITO_DATA (default ./data). It only reads. Blocks whose signatures were
// moved to an archive are counted, not checked.
import { join } from 'node:path';
import '../core/native-mldsa.ts';
import { useDovetail } from '../node/dovetail.ts';
import { verifyChain } from '../node/verify-chain.ts';

const DATA = process.env.COGITO_DATA ?? join(process.cwd(), 'data');
try {
  const program = useDovetail();
  console.log(program ? `checking proofs with ${program}` : 'no Dovetail program: a block with a proof will fail');
  const r = verifyChain(DATA, (h) => console.log(`  ${h} blocks`));
  const list = [...r.proofs].map(([v, n]) => `${n} with version ${v}`).join(', ') || 'none';
  console.log(`OK: ${r.height} blocks checked${r.archived ? ` (${r.archived} with archived signatures only counted)` : ''}. Proofs checked: ${list}.`);
} catch (e) {
  console.error(`FAILED: ${(e as Error).message}`);
  process.exit(1);
}
