// Post-quantum cryptography for Cogito.
//
// Signatures: ML-DSA (FIPS 204). ML-DSA-87 is the CNSA 2.0 parameter set and the default.
// Hashing:    SHA3-256 (FIPS 202) for ids, addresses and commitments.
//
// Every key and signature is tagged with its algorithm, so a scheme can be retired
// by a coordinated upgrade without changing address formats or wallet code.

import { ml_dsa65, ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

export type SigAlg = 'ML-DSA-87' | 'ML-DSA-65';

interface Scheme {
  keygen(seed: Uint8Array): { publicKey: Uint8Array; secretKey: Uint8Array };
  sign(msg: Uint8Array, secretKey: Uint8Array): Uint8Array;
  verify(sig: Uint8Array, msg: Uint8Array, publicKey: Uint8Array): boolean;
}

const SCHEMES: Record<SigAlg, Scheme> = {
  'ML-DSA-87': ml_dsa87 as unknown as Scheme,
  'ML-DSA-65': ml_dsa65 as unknown as Scheme,
};

/** One-byte tags baked into addresses. */
const ALG_TAG: Record<SigAlg, string> = { 'ML-DSA-87': '87', 'ML-DSA-65': '65' };

export const DEFAULT_ALG: SigAlg = 'ML-DSA-87';

export interface KeyPair {
  alg: SigAlg;
  seed: string; // hex, 32 bytes: the only secret you need to back up
  publicKey: string; // hex
  secretKey: string; // hex (derived from seed)
  address: string;
}

export function isSigAlg(x: unknown): x is SigAlg {
  return typeof x === 'string' && x in SCHEMES;
}

export function keyPairFromSeed(seedHex: string, alg: SigAlg = DEFAULT_ALG): KeyPair {
  const seed = hexToBytes(seedHex);
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  const { publicKey, secretKey } = SCHEMES[alg].keygen(seed);
  const pk = bytesToHex(publicKey);
  return { alg, seed: seedHex, publicKey: pk, secretKey: bytesToHex(secretKey), address: addressFromPublicKey(pk, alg) };
}

export function generateKeyPair(alg: SigAlg = DEFAULT_ALG): KeyPair {
  return keyPairFromSeed(bytesToHex(randomBytes(32)), alg);
}

/** cog<alg-tag>_<first 40 hex chars of SHA3-256(tag || publicKey)> */
export function addressFromPublicKey(publicKeyHex: string, alg: SigAlg): string {
  const tag = ALG_TAG[alg];
  const h = sha3_256(new Uint8Array([...utf8ToBytes(tag), ...hexToBytes(publicKeyHex)]));
  return `cog${tag}_${bytesToHex(h).slice(0, 40)}`;
}

export function isAddress(x: unknown): x is string {
  return typeof x === 'string' && /^cog(87|65)_[0-9a-f]{40}$/.test(x);
}

export function sign(alg: SigAlg, secretKeyHex: string, msg: Uint8Array): string {
  return bytesToHex(SCHEMES[alg].sign(msg, hexToBytes(secretKeyHex)));
}

export function verify(alg: SigAlg, publicKeyHex: string, msg: Uint8Array, sigHex: string): boolean {
  try {
    return SCHEMES[alg].verify(hexToBytes(sigHex), msg, hexToBytes(publicKeyHex));
  } catch {
    return false;
  }
}

export function sha3Hex(data: string | Uint8Array): string {
  return bytesToHex(sha3_256(typeof data === 'string' ? utf8ToBytes(data) : data));
}

export function sha3Bytes(data: string | Uint8Array): Uint8Array {
  return sha3_256(typeof data === 'string' ? utf8ToBytes(data) : data);
}

/** Deterministic JSON: object keys sorted recursively. Used for everything that gets hashed or signed. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function randomHex(bytes = 32): string {
  return bytesToHex(randomBytes(bytes));
}

export { utf8ToBytes };
