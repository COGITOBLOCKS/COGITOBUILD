// Private transfers (PARAMS.privacy): fixed-amount pools. A deposit puts a commitment into a pool's tree and the pool's
// amount into the pool; a withdrawal proves, with a Plonky3 STARK (native/private), that it knows the secret of some
// deposit in the tree, without saying which, and spends its nullifier once. Nothing links the two but the amount and
// the time, so pools have fixed amounts and a withdrawal must use a tree root at least minDelayBlocks old.
//
// The proofs are made and checked by a Rust program that only Node programs can run: a node plugs it in with
// setPrivacyBackend, as with Dovetail. Digests are 8 KoalaBear field elements, written as 64 hex (8 × u32 little-endian).
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha3_256, shake256 } from '@noble/hashes/sha3.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { bytesToHex, hexToBytes, sha3Bytes, utf8ToBytes } from './crypto.ts';

export const KOALABEAR_P = 2_130_706_433;

export interface PrivacyBackend {
  name: string;
  revision?: string;
  /** The root of a pool's tree over these leaves (in deposit order). */
  root(leaves: string[]): string;
  /** Is `proof` a valid withdrawal for these public values? */
  verify(root: string, nullifier: string, bind: string, proof: Uint8Array): boolean;
}

let backend: PrivacyBackend | null = null;
export const setPrivacyBackend = (b: PrivacyBackend | null): void => {
  backend = b;
};
export const getPrivacyBackend = (): PrivacyBackend | null => backend;

/** 8 canonical KoalaBear elements, as 64 hex. */
export function isDigest(x: unknown): x is string {
  if (typeof x !== 'string' || !/^[0-9a-f]{64}$/.test(x)) return false;
  const b = hexToBytes(x);
  const v = new DataView(b.buffer, b.byteOffset);
  for (let i = 0; i < 8; i++) if (v.getUint32(4 * i, true) >= KOALABEAR_P) return false;
  return true;
}

/** Field elements from a hash: 4 bytes each, reduced below the prime. */
function digestFrom(bytes: Uint8Array, n = 8): string {
  const out = new Uint8Array(4 * n);
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  const o = new DataView(out.buffer);
  for (let i = 0; i < n; i++) o.setUint32(4 * i, v.getUint32(4 * i, true) % KOALABEAR_P, true);
  return bytesToHex(out);
}

/** What a withdrawal's proof is bound to: the chain, the pool, who gets the coins and who sends the transaction. */
export function withdrawalBinding(chainId: string, pool: number, to: string, from: string): string {
  return digestFrom(sha3Bytes(`COGITA_PRIVATE_V1|${chainId}|${pool}|${to}|${from}`));
}

/** A new secret note: ns (8 elements) and s (7), as hex. Keep it: it is the only way to withdraw. */
export function newNote(): { ns: string; s: string } {
  const ns = digestFrom(new Uint8Array([...randomBytes(32)]));
  const s = digestFrom(new Uint8Array([...randomBytes(32)]), 7);
  return { ns, s };
}

// ---------- viewing keys: a deposit may carry its note encrypted to a viewing key ----------
// ML-KEM-768 gives a shared secret; SHAKE256 of it is the keystream and HMAC-SHA3-256 the tag (encrypt, then MAC).
// The chain only stores the bytes; whoever holds the viewing key's secret can read which deposit is whose.

export function newViewingKey(): { publicKey: string; secretKey: string } {
  const k = ml_kem768.keygen(randomBytes(64));
  return { publicKey: bytesToHex(k.publicKey), secretKey: bytesToHex(k.secretKey) };
}

const streamKey = (shared: Uint8Array, label: string, n: number) => shake256(new Uint8Array([...utf8ToBytes(label), ...shared]), { dkLen: n });

export function sealForViewer(viewPublicKey: string, plaintext: Uint8Array): string {
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(hexToBytes(viewPublicKey));
  const stream = streamKey(sharedSecret, 'COGITA_VIEW_STREAM_V1', plaintext.length);
  const body = plaintext.map((b, i) => b ^ stream[i]);
  const tag = hmac(sha3_256, streamKey(sharedSecret, 'COGITA_VIEW_MAC_V1', 32), new Uint8Array([...cipherText, ...body]));
  return bytesToHex(new Uint8Array([...cipherText, ...body, ...tag]));
}

/** The plaintext, or null if this note is not for this key or was changed. */
export function openAsViewer(viewSecretKey: string, sealed: string): Uint8Array | null {
  const all = hexToBytes(sealed);
  const ctLen = 1088;
  if (all.length < ctLen + 32) return null;
  const cipherText = all.subarray(0, ctLen);
  const body = all.subarray(ctLen, all.length - 32);
  const tag = all.subarray(all.length - 32);
  const shared = ml_kem768.decapsulate(cipherText, hexToBytes(viewSecretKey));
  const expect = hmac(sha3_256, streamKey(shared, 'COGITA_VIEW_MAC_V1', 32), new Uint8Array([...cipherText, ...body]));
  if (!expect.every((b, i) => b === tag[i])) return null;
  const stream = streamKey(shared, 'COGITA_VIEW_STREAM_V1', body.length);
  return body.map((b, i) => b ^ stream[i]);
}
