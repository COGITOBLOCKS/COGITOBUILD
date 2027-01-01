// Stress test with every January 2027 switch on (bigger blocks, fees, batching, Dovetail), on a local chain only:
// fills blocks of N plain transfers and measures the time to make and to check them, the bytes, and the fee burned.
//   npx tsx scripts/stress-all-on.ts 2500 4096
// Needs the Dovetail program (docs/DOVETAIL.md). Touches nothing outside this process.
import '../src/core/native-mldsa.ts';
import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
import { setAggregator } from '../src/core/aggregate.ts';
import { Chain, type Genesis } from '../src/core/chain.ts';
import { generateKeyPair, type KeyPair } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { buildTx } from '../src/core/tx.ts';
import { dovetailAggregator } from '../src/node/dovetail.ts';

const sizes = process.argv.slice(2).map(Number).filter((n) => n > 0);
if (!sizes.length) sizes.push(2_500, 4_096);
const S = PARAMS as unknown as Record<string, { fromHeight: number; maxTxPerBlock?: number }>;
S.upgrade.fromHeight = 0;
S.throughput.fromHeight = 10;
S.throughput.maxTxPerBlock = Math.max(...sizes);
S.fees.fromHeight = S.batching.fromHeight = S.dovetail.fromHeight = 10;
(PARAMS.fees as { maxBlockBytes: number }).maxBlockBytes = 2_000_000;
setAggregator(dovetailAggregator());
console.log(`${cpus().length} CPU threads (${cpus()[0]?.model ?? '?'}), everything on, 8 s blocks`);

for (const n of sizes) {
  const keys: KeyPair[] = Array.from({ length: n }, () => generateKeyPair());
  let t = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  const v = generateKeyPair();
  const genesis: Genesis = { chainId: PARAMS.chainId, timestamp: t, message: 'stress', validators: [{ address: v.address, alg: v.alg, publicKey: v.publicKey }], allocations: keys.map((k) => ({ address: k.address, units: 10 ** 9 })) };
  const chain = new Chain(genesis);
  const block = () => { t += 8_000; return chain.produceBlock(v, t); };
  while (chain.height < 10) block();
  // First transactions carry each public key (about 5.6 KB to the fee): the 2 MB cap spreads them over several blocks.
  keys.forEach((k, i) => chain.submitTx(buildTx(k, 0, { type: 'transfer', to: keys[(i + 1) % n].address, amount: 1 }, chain.genesisHash)));
  let first = 0;
  while (chain.mempool.length) { block(); first++; }
  // Then a full block of plain transfers naming stored keys.
  keys.forEach((k, i) => chain.submitTx(buildTx(k, 1, { type: 'transfer', to: keys[(i + 1) % n].address, amount: 1 }, chain.genesisHash, { keyKnown: true })));
  const burned = chain.burnedUnits;
  const t0 = performance.now();
  const b = block();
  const make = performance.now() - t0;
  const follower = new Chain(genesis);
  for (const blk of chain.blocks.slice(0, -1)) follower.applyBlock(structuredClone(blk), t + 60_000);
  const t1 = performance.now();
  follower.applyBlock(structuredClone(b), t + 60_000);
  const check = performance.now() - t1;
  const bytes = JSON.stringify(b).length;
  console.log(`${n} tx: first transactions took ${first} blocks (2 MB cap); full block: ${b.txs.length} tx, ${(bytes / 1e6).toFixed(2)} MB, proof ${b.sigProof ? ((b.sigProof.length / 2) / 1024).toFixed(0) + ' KB' : 'none'}, made in ${(make / 1000).toFixed(2)} s, checked in ${(check / 1000).toFixed(2)} s, ${chain.mempool.length} left waiting, fee burned ${((chain.burnedUnits - burned) / 1e6).toFixed(4)} COGITA`);
}
