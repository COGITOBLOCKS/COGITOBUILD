// Cogito key system.
//
//   24 words (BIP39 English, 256 bits of entropy)
//     └─ root key    SHA3("COGITO_KEY_V1|root|"   ‖ entropy) → ML-DSA-87   controls the account
//     └─ device key  SHA3("COGITO_KEY_V1|device|i|" ‖ entropy) → ML-DSA-87 day-to-day sending, with limits
//     └─ mining key  SHA3("COGITO_KEY_V1|mining|i|" ‖ entropy) → ML-DSA-87 can ONLY submit puzzle answers
//
// The 24 words restore every key. The account address is the root key's address and never changes;
// device and mining keys are registered on-chain by the root key and can be revoked at any time.
//
// Encryption at rest and for copy/paste backups: scrypt (N=2^17) + AES-256-GCM.
// AES-256 keeps ~128-bit security even against quantum (Grover) attacks.

import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import { createCipheriv, createDecipheriv, scryptSync } from 'node:crypto';
import { keyPairFromSeed, sha3Bytes, type KeyPair } from './crypto.ts';

export type KeyRole = 'root' | 'device' | 'mining';

export function newMnemonic(): string {
  return entropyToMnemonic(randomBytes(32), wordlist);
}

export function normalizeMnemonic(words: string): string {
  return words.trim().toLowerCase().split(/\s+/).join(' ');
}

export function isValidMnemonic(words: string): boolean {
  const w = normalizeMnemonic(words);
  return w.split(' ').length === 24 && validateMnemonic(w, wordlist);
}

export function mnemonicToEntropyHex(words: string): string {
  const w = normalizeMnemonic(words);
  if (!isValidMnemonic(w)) throw new Error('invalid recovery phrase: expected 24 valid words with a correct checksum');
  return bytesToHex(mnemonicToEntropy(w, wordlist));
}

export function entropyToWords(entropyHex: string): string {
  return entropyToMnemonic(hexToBytes(entropyHex), wordlist);
}

export function deriveKey(entropyHex: string, role: KeyRole, index = 0): KeyPair {
  const label = role === 'root' ? 'COGITO_KEY_V1|root|' : `COGITO_KEY_V1|${role}|${index}|`;
  const seed = sha3Bytes(new Uint8Array([...new TextEncoder().encode(label), ...hexToBytes(entropyHex)]));
  return keyPairFromSeed(bytesToHex(seed), 'ML-DSA-87');
}

// ---------- password encryption ----------

const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

export interface EncryptedBlob {
  kdf: 'scrypt';
  N: number;
  r: number;
  p: number;
  salt: string;
  cipher: 'aes-256-gcm';
  iv: string;
  ct: string;
  tag: string;
}

export function encryptSecret(plain: Uint8Array, password: string): EncryptedBlob {
  if (password.length < 8) throw new Error('password must be at least 8 characters');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(password.normalize('NFKC'), salt, 32, SCRYPT);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, salt: bytesToHex(salt), cipher: 'aes-256-gcm', iv: bytesToHex(iv), ct: ct.toString('hex'), tag: c.getAuthTag().toString('hex') };
}

/** Refuse keystores whose settings we never write: a tampered file must not make scrypt run for hours. */
function keystoreProblem(b: EncryptedBlob): string | null {
  const hex = (v: unknown, len?: number) => typeof v === 'string' && /^[0-9a-f]*$/.test(v) && v.length % 2 === 0 && (len === undefined || v.length === len);
  if (!b || typeof b !== 'object') return 'not a keystore';
  if (b.kdf !== 'scrypt' || b.cipher !== 'aes-256-gcm') return 'unsupported keystore format';
  // Wallets have always written N = 2^17, r = 8, p = 1; allow cheaper legacy N down to 2^14, nothing higher.
  if (!Number.isSafeInteger(b.N) || b.N < 2 ** 14 || b.N > SCRYPT.N || (b.N & (b.N - 1)) !== 0 || b.r !== SCRYPT.r || b.p !== SCRYPT.p) return 'unexpected keystore settings';
  if (!hex(b.salt, 32) || !hex(b.iv, 24) || !hex(b.tag, 32) || !hex(b.ct) || b.ct.length === 0 || b.ct.length > 2048) return 'damaged keystore';
  return null;
}

export function decryptSecret(blob: EncryptedBlob, password: string): Uint8Array {
  const problem = keystoreProblem(blob);
  if (problem) throw new Error(`${problem}: this wallet file was altered or is not a Cogito keystore`);
  const key = scryptSync(password.normalize('NFKC'), hexToBytes(blob.salt), 32, { N: blob.N, r: blob.r, p: blob.p, maxmem: SCRYPT.maxmem });
  const d = createDecipheriv('aes-256-gcm', key, hexToBytes(blob.iv));
  d.setAuthTag(Buffer.from(blob.tag, 'hex'));
  try {
    return new Uint8Array(Buffer.concat([d.update(Buffer.from(blob.ct, 'hex')), d.final()]));
  } catch {
    throw new Error('wrong password (or the data was altered)');
  }
}

// ---------- copy/paste backup string ----------
// COGITO1-<base64url(salt16 ‖ iv12 ‖ tag16 ‖ ciphertext32)>
// Meaningless anywhere else; only a Cogito wallet + the backup password can open it.

const BACKUP_PREFIX = 'COGITO1-';

export function makeBackupString(entropyHex: string, password: string): string {
  const b = encryptSecret(hexToBytes(entropyHex), password);
  const raw = Buffer.concat([Buffer.from(b.salt, 'hex'), Buffer.from(b.iv, 'hex'), Buffer.from(b.tag, 'hex'), Buffer.from(b.ct, 'hex')]);
  return BACKUP_PREFIX + raw.toString('base64url');
}

export function isBackupString(s: string): boolean {
  return s.trim().startsWith(BACKUP_PREFIX);
}

export function openBackupString(backup: string, password: string): string {
  const raw = Buffer.from(backup.trim().slice(BACKUP_PREFIX.length), 'base64url');
  if (raw.length !== 16 + 12 + 16 + 32) throw new Error('backup string is damaged or incomplete');
  const blob: EncryptedBlob = {
    kdf: 'scrypt', N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p,
    salt: raw.subarray(0, 16).toString('hex'),
    cipher: 'aes-256-gcm',
    iv: raw.subarray(16, 28).toString('hex'),
    tag: raw.subarray(28, 44).toString('hex'),
    ct: raw.subarray(44).toString('hex'),
  };
  return bytesToHex(decryptSecret(blob, password));
}
