// Post-quantum cryptography for Cogita.
//
// Signatures: ML-DSA (FIPS 204). ML-DSA-87 is the CNSA 2.0 parameter set and the default.
// Hashing:    SHA3-256 (FIPS 202) for ids, addresses and commitments.
//
// Every key and signature is tagged with its algorithm, so a scheme can be retired
// by a coordinated upgrade without changing address formats or wallet code.

import { ml_dsa65, ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { falcon1024padded } from '@noble/post-quantum/falcon.js';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * FALCON-1024 is the round 3 Falcon with fixed-length signatures, for mining keys only (PARAMS.falcon).
 * It is not FN-DSA (FIPS 206), which will need a name and address tag of its own.
 */
export type SigAlg = 'ML-DSA-87' | 'ML-DSA-65' | 'FALCON-1024';
export type MlDsaAlg = Exclude<SigAlg, 'FALCON-1024'>;

export const SIG_BYTES: Record<SigAlg, number> = { 'ML-DSA-87': 4627, 'ML-DSA-65': 3309, 'FALCON-1024': 1280 };
export const PUBLIC_KEY_BYTES: Record<SigAlg, number> = { 'ML-DSA-87': 2592, 'ML-DSA-65': 1952, 'FALCON-1024': 1793 };

interface Scheme {
  keygen(seed: Uint8Array): { publicKey: Uint8Array; secretKey: Uint8Array };
  sign(msg: Uint8Array, secretKey: Uint8Array): Uint8Array;
  verify(sig: Uint8Array, msg: Uint8Array, publicKey: Uint8Array): boolean;
}

const SCHEMES: Record<SigAlg, Scheme> = {
  'ML-DSA-87': ml_dsa87 as unknown as Scheme,
  'ML-DSA-65': ml_dsa65 as unknown as Scheme,
  'FALCON-1024': falcon1024padded as unknown as Scheme,
};

/** One-byte tags baked into addresses. */
const ALG_TAG: Record<SigAlg, string> = { 'ML-DSA-87': '87', 'ML-DSA-65': '65', 'FALCON-1024': 'f1' };

export const DEFAULT_ALG: SigAlg = 'ML-DSA-87';

export interface KeyPair {
  alg: SigAlg;
  seed: string; // hex, 32 bytes: the only secret you need to back up ('' for Falcon: keep secretKey)
  publicKey: string; // hex
  secretKey: string; // hex (derived from seed)
  address: string;
}

export function isSigAlg(x: unknown): x is SigAlg {
  return typeof x === 'string' && x in SCHEMES;
}

// ---------- signing backend ----------
// By default keys and signatures use @noble/post-quantum (pure JavaScript: correct and portable,
// but JavaScript can't promise constant-time execution). A Node-only module
// (src/node/native-mldsa.ts) can plug in OpenSSL's ML-DSA, which is written to resist timing side
// channels. It is the same FIPS 204 algorithm: identical public keys from the same seed, and
// signatures every node accepts.
//
// Checking signatures uses it too, because it is faster. Every node must accept exactly the same
// signatures, or the chain splits. So a refusal is always confirmed by noble, and the two are compared on
// malformed signatures in test/fast-checks.test.ts.

export interface MLDSABackend {
  name: string;
  publicKeyFromSeed(alg: MlDsaAlg, seed: Uint8Array): Uint8Array;
  signWithSeed(alg: MlDsaAlg, seed: Uint8Array, msg: Uint8Array): Uint8Array;
  /** true: valid. false: noble decides. */
  verify?(alg: MlDsaAlg, publicKey: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean;
}
let backend: MLDSABackend | null = null;
/** Keys made while a backend is active carry `seed:<hex>` instead of the expanded secret key. */
const SEED_PREFIX = 'seed:';

export function setMLDSABackend(b: MLDSABackend | null): void {
  backend = b;
}
export function mldsaBackendName(): string {
  return backend?.name ?? 'noble (pure JavaScript)';
}

export function keyPairFromSeed(seedHex: string, alg: SigAlg = DEFAULT_ALG): KeyPair {
  // Another Falcon implementation, or a later version of this one, can make a different key from the same seed.
  if (alg === 'FALCON-1024') throw new Error('a Falcon key cannot be restored from a seed');
  const seed = hexToBytes(seedHex);
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  if (backend) {
    const pk = bytesToHex(backend.publicKeyFromSeed(alg, seed));
    return { alg, seed: seedHex, publicKey: pk, secretKey: SEED_PREFIX + seedHex, address: addressFromPublicKey(pk, alg) };
  }
  const { publicKey, secretKey } = SCHEMES[alg].keygen(seed);
  const pk = bytesToHex(publicKey);
  return { alg, seed: seedHex, publicKey: pk, secretKey: bytesToHex(secretKey), address: addressFromPublicKey(pk, alg) };
}

export function generateKeyPair(alg: SigAlg = DEFAULT_ALG): KeyPair {
  if (alg === 'FALCON-1024') {
    const { publicKey, secretKey } = falcon1024padded.keygen(randomBytes(48));
    return falconKeyPair(bytesToHex(publicKey), bytesToHex(secretKey));
  }
  return keyPairFromSeed(bytesToHex(randomBytes(32)), alg);
}

/** A Falcon key from its saved halves. Making one takes about 0.4 s: a server does that in src/node/falcon-keys.ts. */
export function falconKeyPair(publicKey: string, secretKey: string): KeyPair {
  return { alg: 'FALCON-1024', seed: '', publicKey, secretKey, address: addressFromPublicKey(publicKey, 'FALCON-1024') };
}

// ---------- addresses (v2) ----------
// cog<tag>_<64 hex: full SHA3-256(tag ‖ publicKey)>_<4-char checksum>
//   e.g. cog87_5903…c47d9a1e…_k7q2
// The full 256-bit hash keeps addresses at the same quantum-safety level as the rest of the
// system; the checksum (20 bits, bech32 alphabet) makes a typo fail validation instead of
// sending coins to an address nobody owns (a random typo slips through ~1 in a million times).

const CHECK_ALPHABET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const ADDRESS_RE = /^cog(87|65)_[0-9a-f]{64}_[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{4}$/;
export const ADDRESS_PATTERN = 'cog(?:87|65)_[0-9a-f]{64}_[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{4}';

/** A Falcon key's own address. Never an account: isAddress says no, so nothing can be sent to it. */
const FALCON_RE = /^cogf1_[0-9a-f]{64}_[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{4}$/;

function addressChecksum(body: string): string {
  const h = sha3_256(utf8ToBytes(`COGITO_ADDR_V2|${body}`));
  const bits = (h[0] << 12) | (h[1] << 4) | (h[2] >> 4); // 20 bits
  let out = '';
  for (let i = 3; i >= 0; i--) out += CHECK_ALPHABET[(bits >> (i * 5)) & 31];
  return out;
}

export function addressFromPublicKey(publicKeyHex: string, alg: SigAlg): string {
  const tag = ALG_TAG[alg];
  const h = sha3_256(new Uint8Array([...utf8ToBytes(tag), ...hexToBytes(publicKeyHex)]));
  const body = `cog${tag}_${bytesToHex(h)}`;
  return `${body}_${addressChecksum(body)}`;
}

/** Valid format AND valid checksum. */
export function isAddress(x: unknown): x is string {
  if (typeof x !== 'string' || !ADDRESS_RE.test(x)) return false;
  const i = x.lastIndexOf('_');
  return addressChecksum(x.slice(0, i)) === x.slice(i + 1);
}

/** The address of a key that can sign for an account: an account address, or a Falcon mining key's. */
export function isKeyAddress(x: unknown): x is string {
  if (isAddress(x)) return true;
  if (typeof x !== 'string' || !FALCON_RE.test(x)) return false;
  const i = x.lastIndexOf('_');
  return addressChecksum(x.slice(0, i)) === x.slice(i + 1);
}

export const algOfAddress = (address: string): SigAlg => (Object.keys(ALG_TAG) as SigAlg[]).find((a) => address.startsWith(`cog${ALG_TAG[a]}_`)) ?? DEFAULT_ALG;

/** Why an address-looking string is invalid, for friendly error messages. */
export function addressProblem(x: string): string | null {
  if (isAddress(x)) return null;
  if (/^cog(87|65)_[0-9a-f]{64}_[a-z0-9]{4}$/i.test(x)) return 'checksum does not match: the address has a typo';
  if (/^cog(87|65)_[0-9a-f]{40}$/.test(x)) return 'old-format address (pre-v0.3); ask for a new one';
  return 'not a Cogita address';
}

/** Short display form: cog87_59038894…c47d_k7q2 */
export function shortAddress(a: string): string {
  return isKeyAddress(a) ? `${a.slice(0, 14)}…${a.slice(-9)}` : a;
}

export function sign(alg: SigAlg, secretKeyHex: string, msg: Uint8Array): string {
  if (alg !== 'FALCON-1024' && secretKeyHex.startsWith(SEED_PREFIX)) {
    const seed = hexToBytes(secretKeyHex.slice(SEED_PREFIX.length));
    if (backend) return bytesToHex(backend.signWithSeed(alg, seed, msg));
    return bytesToHex(SCHEMES[alg].sign(msg, SCHEMES[alg].keygen(seed).secretKey)); // backend switched off since
  }
  return bytesToHex(SCHEMES[alg].sign(msg, hexToBytes(secretKeyHex)));
}

export function verify(alg: SigAlg, publicKeyHex: string, msg: Uint8Array, sigHex: string): boolean {
  try {
    const sig = hexToBytes(sigHex);
    const publicKey = hexToBytes(publicKeyHex);
    if (backend && alg !== 'FALCON-1024' && backend.verify?.(alg, publicKey, msg, sig)) return true;
    return SCHEMES[alg].verify(sig, msg, publicKey);
  } catch {
    return false;
  }
}

// ---------- hashing backend ----------
// SHA3-256 is fully specified (FIPS 202): every correct implementation gives the same bytes for the same
// input. Node programs can plug in OpenSSL's (src/core/native-sha3.ts), about 14x faster than JavaScript,
// which matters because the state root hashes the whole state after every block. Browsers keep noble.
let sha3Impl: (data: Uint8Array) => Uint8Array = sha3_256;
let sha3Name = 'noble (pure JavaScript)';
export function setSha3Backend(fn: ((data: Uint8Array) => Uint8Array) | null, name = 'custom'): void {
  sha3Impl = fn ?? sha3_256;
  sha3Name = fn ? name : 'noble (pure JavaScript)';
}
export function sha3BackendName(): string {
  return sha3Name;
}

export function sha3Hex(data: string | Uint8Array): string {
  return bytesToHex(sha3Impl(typeof data === 'string' ? utf8ToBytes(data) : data));
}

export function sha3Bytes(data: string | Uint8Array): Uint8Array {
  return sha3Impl(typeof data === 'string' ? utf8ToBytes(data) : data);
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

export { bytesToHex, hexToBytes, utf8ToBytes };
