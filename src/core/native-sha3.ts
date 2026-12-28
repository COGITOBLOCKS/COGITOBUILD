// Faster hashing: OpenSSL's SHA3-256 through Node's built-in crypto, about 14x faster than JavaScript.
//
// SHA3-256 (FIPS 202) has exactly one correct output for each input, so this changes speed only: every
// hash, address, block hash and state root stays byte-for-byte the same. A self-test against noble runs
// first; if it fails, or the runtime has no SHA3, nothing changes. Imported by native-mldsa.ts, so every
// Node program that loads that gets it. COGITO_CRYPTO=noble switches this off too.

import { createHash, getHashes } from 'node:crypto';
import { sha3_256 } from '@noble/hashes/sha3.js';
import { setSha3Backend } from './crypto.ts';

function opensslSha3(data: Uint8Array): Uint8Array {
  const d = createHash('sha3-256').update(data).digest();
  return new Uint8Array(d.buffer, d.byteOffset, d.length);
}

export function selfTest(): boolean {
  const inputs = [new Uint8Array(0), new Uint8Array([0x61, 0x62, 0x63]), new Uint8Array(135).fill(7), new Uint8Array(136).fill(7), new Uint8Array(100_003).map((_, i) => (i * 31) & 255)];
  return inputs.every((x) => Buffer.from(opensslSha3(x)).equals(Buffer.from(sha3_256(x))));
}

if (process.env.COGITO_CRYPTO !== 'noble' && getHashes().includes('sha3-256')) {
  try {
    if (selfTest()) setSha3Backend(opensslSha3, `OpenSSL ${process.versions.openssl}`);
  } catch {
    /* keep noble */
  }
}
