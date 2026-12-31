// Hardened signing and faster checking: OpenSSL's ML-DSA through Node's built-in crypto (Node 24+, OpenSSL 3.5+).
//
// Import this module once at start-up in Node programs (node, wallet, connector, bots). If the runtime
// has ML-DSA and the self-test passes, key generation and signing move from pure JavaScript to
// OpenSSL, which is written to resist timing side channels. Otherwise nothing changes.
//
// Keys come from the same 32-byte seed (FIPS 204 ML-DSA.KeyGen_internal): we hand OpenSSL a
// "seed-only" PKCS#8 key, so public keys, addresses and every existing wallet stay the same. Checked
// against OpenSSL: identical public keys for ML-DSA-87 and -65, and signatures verify across both
// libraries in each direction. Checking a signature is about 10 times faster too (see crypto.ts).
//
// COGITO_CRYPTO=noble switches this off.

import { createPrivateKey, createPublicKey, sign as osslSign, verify as osslVerify, type KeyObject } from 'node:crypto';
import { addressFromPublicKey, PUBLIC_KEY_BYTES, setMLDSABackend, SIG_BYTES, verify, type MlDsaAlg, type MLDSABackend } from './crypto.ts';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import './native-sha3.ts'; // OpenSSL SHA3-256 (same hashes, faster)

/** ML-DSA object identifiers (NIST CSOR 2.16.840.1.101.3.4.3.x), DER-encoded. */
const OID: Record<MlDsaAlg, string> = { 'ML-DSA-65': '0609608648016503040312', 'ML-DSA-87': '0609608648016503040313' };

/** PKCS#8 PrivateKeyInfo holding only the seed: SEQUENCE { 0, SEQUENCE { OID }, OCTET STRING { [0] seed } }. */
export function seedOnlyPkcs8(alg: MlDsaAlg, seed: Uint8Array): Buffer {
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  return Buffer.concat([Buffer.from(`3034020100300b${OID[alg]}04228020`, 'hex'), Buffer.from(seed)]);
}

/** The same key as an OpenSSL one: SubjectPublicKeyInfo is this and then the raw key. */
export const SPKI_HEAD: Record<MlDsaAlg, string> = { 'ML-DSA-65': `308207b2300b${OID['ML-DSA-65']}038207a100`, 'ML-DSA-87': `30820a32300b${OID['ML-DSA-87']}03820a2100` };

const cache = new Map<string, KeyObject>();
function privateKey(alg: MlDsaAlg, seed: Uint8Array): KeyObject {
  const id = `${alg}:${bytesToHex(seed)}`;
  let k = cache.get(id);
  if (!k) {
    k = createPrivateKey({ key: seedOnlyPkcs8(alg, seed), format: 'der', type: 'pkcs8' });
    if (cache.size > 1000) cache.clear(); // traffic bots use ~100 keys; a node uses a few
    cache.set(id, k);
  }
  return k;
}

/** OpenSSL's own answer. Use verify() from crypto.ts, where a refusal is confirmed by noble. */
export function nativeVerify(alg: MlDsaAlg, publicKey: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean {
  // OpenSSL reads the key it needs and ignores bytes after it. Noble refuses such a key, so every node must.
  if (publicKey.length !== PUBLIC_KEY_BYTES[alg] || sig.length !== SIG_BYTES[alg]) return false;
  try {
    const key = createPublicKey({ key: Buffer.concat([Buffer.from(SPKI_HEAD[alg], 'hex'), publicKey]), format: 'der', type: 'spki' });
    return osslVerify(null, msg, key, sig);
  } catch {
    return false;
  }
}

const opensslBackend: MLDSABackend = {
  name: `OpenSSL ${process.versions.openssl} (native)`,
  publicKeyFromSeed(alg, seed) {
    const spki = createPublicKey(privateKey(alg, seed)).export({ type: 'spki', format: 'der' });
    return new Uint8Array(spki.subarray(spki.length - PUBLIC_KEY_BYTES[alg])); // raw key ends the SPKI
  },
  signWithSeed(alg, seed, msg) {
    return new Uint8Array(osslSign(null, msg, privateKey(alg, seed))); // pure ML-DSA, empty context
  },
  verify: nativeVerify,
};

/** Published test vectors (docs/SPEC.md §12): seed 00×32 → these addresses. */
const VECTORS: [MlDsaAlg, string][] = [
  ['ML-DSA-87', 'cog87_277f050a0046117517849a91a6b320111934a576e89d0637794c2c595376665f_fldj'],
  ['ML-DSA-65', 'cog65_d284e8886bf6bcee8d443b3f386e241975e26be73d9521a3e6760488e27693df_9dlj'],
];

export type NativeStatus = { enabled: true; backend: string } | { enabled: false; reason: string };

/** Turn on OpenSSL signing if available and correct. Safe to call more than once. */
export function enableNativeMLDSA(env: Record<string, string | undefined> = process.env): NativeStatus {
  if (env.COGITO_CRYPTO === 'noble') return { enabled: false, reason: 'switched off (COGITO_CRYPTO=noble)' };
  try {
    const seed = new Uint8Array(32);
    const msg = new TextEncoder().encode('COGITO_NATIVE_SELFTEST');
    for (const [alg, expected] of VECTORS) {
      const pk = bytesToHex(opensslBackend.publicKeyFromSeed(alg, seed));
      if (addressFromPublicKey(pk, alg) !== expected) throw new Error(`${alg} key does not match the test vector`);
      const sig = bytesToHex(opensslBackend.signWithSeed(alg, seed, msg));
      if (!verify(alg, pk, msg, sig)) throw new Error(`${alg} signature does not verify`);
      if (!nativeVerify(alg, hexToBytes(pk), msg, hexToBytes(sig))) throw new Error(`${alg} signature is not recognised`);
    }
  } catch (e) {
    setMLDSABackend(null);
    const m = (e as Error).message;
    return { enabled: false, reason: /key type|unsupported|not supported|invalid|decoder/i.test(m) ? `this Node.js (${process.version}) has no ML-DSA; Node 24 or newer signs with OpenSSL` : `self-test failed: ${m}` };
  }
  setMLDSABackend(opensslBackend);
  return { enabled: true, backend: opensslBackend.name };
}

export const nativeStatus: NativeStatus = enableNativeMLDSA();
