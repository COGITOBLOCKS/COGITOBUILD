// Plugs the Dovetail program (native/dovetail, see docs/DOVETAIL.md) into the chain as its signature aggregator.
//
// The program answers one request per run; the node waits for it, the same way it waits for a signature check. Set
// COGITO_DOVETAIL_BIN to its path, or build it in place: cargo build --release --manifest-path native/dovetail/Cargo.toml.
// Only needed once PARAMS.dovetail is switched on; until then nothing here runs.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MLDSA87_PUBLIC_KEY_BYTES, MLDSA87_SIGNATURE_BYTES, setAggregator, type AggregateRecord, type Aggregator } from '../core/aggregate.ts';
import { PARAMS } from '../core/params.ts';

const OP_PROVE = 1;
const OP_VERIFY = 2;

/** Where the program for a Dovetail version is: COGITO_DOVETAIL_BIN_V<n> (or COGITO_DOVETAIL_BIN for version 1), else built
 *  in place, native/dovetail for version 1 and native/dovetail-v<n> after it. */
export const defaultDovetailBin = (version = 1): string =>
  process.env[`COGITO_DOVETAIL_BIN_V${version}`] || (version === 1 ? process.env.COGITO_DOVETAIL_BIN : undefined) ||
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'native', version === 1 ? 'dovetail' : `dovetail-v${version}`, 'target', 'release', process.platform === 'win32' ? 'cogita-dovetail.exe' : 'cogita-dovetail');

/** The Dovetail git commit the program says it is built from. */
export function programRevision(bin: string): string | null {
  const r = spawnSync(bin, ['--revision'], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};

/** The request the program reads: see native/dovetail/src/main.rs. */
export function encodeRequest(op: number, records: AggregateRecord[], signatures?: Uint8Array[], proof?: Uint8Array): Buffer {
  const parts: Buffer[] = [Buffer.from('CGD1'), Buffer.from([op]), u32(records.length)];
  records.forEach((r, i) => {
    if (r.publicKey.length !== MLDSA87_PUBLIC_KEY_BYTES) throw new Error('not an ML-DSA-87 public key');
    parts.push(Buffer.from(r.publicKey), u32(r.message.length), Buffer.from(r.message));
    if (signatures) {
      if (signatures[i].length !== MLDSA87_SIGNATURE_BYTES) throw new Error('not an ML-DSA-87 signature');
      parts.push(Buffer.from(signatures[i]));
    }
  });
  if (proof) parts.push(u32(proof.length), Buffer.from(proof));
  return Buffer.concat(parts);
}

export function dovetailAggregator(bin = defaultDovetailBin(), revision?: string): Aggregator {
  const run = (input: Buffer) =>
    spawnSync(bin, [], { input, maxBuffer: 16 << 20, env: { ...process.env, RUST_MIN_STACK: process.env.RUST_MIN_STACK || '8388608' } });
  return {
    name: `Dovetail (${bin})`,
    revision,
    prove(records, signatures) {
      const r = run(encodeRequest(OP_PROVE, records, signatures));
      if (r.status !== 0) {
        console.warn(`Dovetail could not prove ${records.length} signatures: ${r.error?.message ?? String(r.stderr).trim()}`);
        return null;
      }
      return new Uint8Array(r.stdout);
    },
    verify(records, proof) {
      const r = run(encodeRequest(OP_VERIFY, records, undefined, proof));
      if (r.status === 0) return true;
      // 3 = the proof is wrong. Anything else means the program could not run, which must not pass as "valid" either.
      if (r.status !== 3) console.warn(`Dovetail could not check a proof: ${r.error?.message ?? String(r.stderr).trim()}`);
      return false;
    },
  };
}

/**
 * Plug in the program of every Dovetail version in PARAMS.dovetail.versions. Returns what it found, or null if a program is
 * missing. Throws if one is built from other Dovetail code than its version pins: its proofs would not match other nodes'.
 */
export function useDovetail(): string | null {
  const found: string[] = [];
  for (const { version, revision } of PARAMS.dovetail.versions) {
    const bin = defaultDovetailBin(version);
    if (!existsSync(bin)) return null;
    const built = programRevision(bin);
    if (built !== revision) throw new Error(`the Dovetail program for version ${version} (${bin}) is built from ${built ?? 'an unknown revision'}, not ${revision}: rebuild it`);
    setAggregator(dovetailAggregator(bin, revision), version);
    found.push(`v${version} ${revision.slice(0, 8)}`);
  }
  return `Dovetail ${found.join(', ')}`;
}
