// Measures blocks of N transfers with Dovetail signature proofs off and on: block size, time to make, time to check.
//   npx tsx scripts/dovetail-bench.ts 256 1000 10000
// Needs the Dovetail program (docs/DOVETAIL.md). Raises the transactions-per-block limit for this run only, so that
// big blocks fit; the chain's own limit is in src/core/params.ts. Every account pays twice: the first block carries
// each public key (2.6 KB), the second names the stored key, as a busy chain would.
import '../src/core/native-mldsa.ts'; // OpenSSL signatures where Node has them, as on the public node
import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
import { setAggregator, type Aggregator } from '../src/core/aggregate.ts';
import { Chain, type Block, type Genesis } from '../src/core/chain.ts';
import { generateKeyPair, mldsaBackendName, type KeyPair } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';
import { buildTx, type Tx } from '../src/core/tx.ts';
import { dovetailAggregator, defaultDovetailBin } from '../src/node/dovetail.ts';

const sizes = process.argv.slice(2).map(Number).filter((n) => n > 0);
if (!sizes.length) sizes.push(256, 1_000, 2_500, 5_000, 10_000);
(PARAMS as { maxTxPerBlock: number }).maxTxPerBlock = Math.max(...sizes);

const timed = { prove: 0, verify: 0 };
const real = dovetailAggregator(defaultDovetailBin());
const dovetail: Aggregator = {
  name: real.name,
  prove(r, s) { const t = performance.now(); const p = real.prove(r, s); timed.prove = performance.now() - t; return p; },
  verify(r, p) { const t = performance.now(); const ok = real.verify(r, p); timed.verify = performance.now() - t; return ok; },
};

const ms = (x: number) => `${(x / 1000).toFixed(2)} s`;
const kb = (x: number) => `${(x / 1024).toFixed(0)} KB`;
console.log(`signatures: ${mldsaBackendName()}; ${cpus().length} CPU threads (${cpus()[0]?.model ?? '?'})`);
console.log('| txs | block | off: size | off: make | off: check | on: size | proof | on: make (prove) | on: check (verify) |');
console.log('|---:|---|---:|---:|---:|---:|---:|---:|---:|');

for (const n of sizes) {
  const keys: KeyPair[] = Array.from({ length: n }, () => generateKeyPair());
  const t0 = Math.floor(Date.now() / 3_600_000) * 3_600_000 - 3_600_000;
  const v = generateKeyPair();
  const genesis: Genesis = { chainId: PARAMS.chainId, timestamp: t0, message: 'bench', validators: [{ address: v.address, alg: v.alg, publicKey: v.publicKey }], allocations: keys.map((k) => ({ address: k.address, units: 10 ** 9 })) };
  const gHash = new Chain(genesis).genesisHash;
  const off = { chain: new Chain(genesis), follower: new Chain(genesis) };
  const on = { chain: new Chain(genesis), follower: new Chain(genesis) };
  for (const [round, label] of [[0, 'first (keys in txs)'], [1, 'later (keys stored)']] as const) {
    const txs: Tx[] = keys.map((k, i) => buildTx(k, round, { type: 'transfer', to: keys[(i + 1) % n].address, amount: 1_000 }, gHash, { keyKnown: round > 0 }));
    const ts = t0 + 10_000 * (round + 1);
    const measure = (side: typeof off, active: boolean) => {
      (PARAMS.dovetail as { fromHeight: number }).fromHeight = active ? 0 : Number.MAX_SAFE_INTEGER - 1;
      setAggregator(active ? dovetail : null);
      for (const tx of txs) { const r = side.chain.submitTx(structuredClone(tx)); if (!r.ok) throw new Error(r.error); }
      let t = performance.now();
      const block: Block = side.chain.produceBlock(v, ts);
      const make = performance.now() - t;
      if (block.txs.length !== n) throw new Error(`block has ${block.txs.length} of ${n}`);
      t = performance.now();
      side.follower.applyBlock(structuredClone(block), ts + 1_000);
      const check = performance.now() - t;
      return { block, make, check, size: Buffer.byteLength(JSON.stringify(block)) };
    };
    const a = measure(off, false);
    timed.prove = timed.verify = 0;
    const b = measure(on, true);
    if (!b.block.sigProof) throw new Error('no proof was made');
    console.log(`| ${n} | ${label} | ${kb(a.size)} | ${ms(a.make)} | ${ms(a.check)} | ${kb(b.size)} | ${kb(b.block.sigProof.length / 2)} | ${ms(b.make)} (${ms(timed.prove)}) | ${ms(b.check)} (${ms(timed.verify)}) |`);
  }
}
