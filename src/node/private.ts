// Plugs the private-pool program (native/private, see docs/PRIVATE-TRANSFERS.md) into the chain, and gives wallets its other two jobs:
// a note's commitment and nullifier, and a withdrawal's proof.
//
// The program answers one request per run. Set COGITO_PRIVATE_BIN to its path, or build it in place:
// cargo build --release --manifest-path native/private/Cargo.toml. Only needed once PARAMS.privacy is switched on.

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PARAMS } from '../core/params.ts';
import { isDigest, setPrivacyBackend, type PrivacyBackend } from '../core/private.ts';

const OP_COMMIT = 1;
const OP_ROOT = 2;
const OP_PROVE = 3;
const OP_VERIFY = 4;

export const defaultPrivateBin = (): string =>
  process.env.COGITO_PRIVATE_BIN || join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'native', 'private', 'target', 'release', process.platform === 'win32' ? 'cogita-private.exe' : 'cogita-private');

const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
const hex = (h: string) => Buffer.from(h, 'hex');
const leavesBytes = (leaves: string[]) => Buffer.concat([u32(leaves.length), ...leaves.map(hex)]);

function run(bin: string, op: number, ...parts: Buffer[]) {
  return spawnSync(bin, [], { input: Buffer.concat([Buffer.from('CGP1'), Buffer.from([op]), ...parts]), maxBuffer: 64 << 20 });
}

function ok(bin: string, op: number, ...parts: Buffer[]): Buffer {
  const r = run(bin, op, ...parts);
  if (r.status !== 0) throw new Error(`private-pool program: ${r.error?.message ?? String(r.stderr).trim()}`);
  return r.stdout;
}

export function privateBackend(bin = defaultPrivateBin(), revision?: string): PrivacyBackend {
  return {
    name: `private pools (${bin})`,
    revision,
    root: (leaves) => ok(bin, OP_ROOT, leavesBytes(leaves)).toString('hex'),
    verify(root, nullifier, bind, proof) {
      const r = run(bin, OP_VERIFY, hex(root), hex(nullifier), hex(bind), u32(proof.length), Buffer.from(proof));
      if (r.status === 0) return true;
      // 3 = the proof is wrong. Anything else means the program could not run, which must not pass as valid either.
      if (r.status !== 3) console.warn(`the private-pool program could not check a proof: ${r.error?.message ?? String(r.stderr).trim()}`);
      return false;
    },
  };
}

/** A note's commitment (its leaf in the tree) and its nullifier. */
export function noteCommitment(note: { ns: string; s: string }, bin = defaultPrivateBin()): { commitment: string; nullifier: string } {
  const out = ok(bin, OP_COMMIT, hex(note.ns), hex(note.s));
  return { commitment: out.subarray(0, 32).toString('hex'), nullifier: out.subarray(32, 64).toString('hex') };
}

/** A withdrawal's proof for the deposit at `index` of `leaves`, bound to `bind` (see withdrawalBinding). */
export function proveWithdrawal(note: { ns: string; s: string }, index: number, leaves: string[], bind: string, bin = defaultPrivateBin()): { root: string; nullifier: string; proof: string } {
  if (!isDigest(bind)) throw new Error('bad binding');
  const out = ok(bin, OP_PROVE, hex(note.ns), hex(note.s), u32(index), leavesBytes(leaves), hex(bind), randomBytes(64));
  return { root: out.subarray(0, 32).toString('hex'), nullifier: out.subarray(32, 64).toString('hex'), proof: out.subarray(64).toString('hex') };
}

/** Plug the program in. Returns what it found, or null if it is missing. Throws if it is built from other Plonky3 code than
 *  PARAMS.privacy pins, because its proofs would not match other nodes'. */
export function usePrivatePools(bin = defaultPrivateBin()): string | null {
  if (!existsSync(bin)) return null;
  const r = spawnSync(bin, ['--revision'], { encoding: 'utf8' });
  const revision = r.status === 0 ? r.stdout.trim() : null;
  if (revision !== PARAMS.privacy.revision) throw new Error(`${bin} is built from Plonky3 ${revision ?? '(unknown)'}, but this chain pins ${PARAMS.privacy.revision}`);
  setPrivacyBackend(privateBackend(bin, revision));
  return bin;
}
