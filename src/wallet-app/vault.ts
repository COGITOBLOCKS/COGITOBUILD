// Password vault for the Cogita wallet app (browser page, browser extension, Android and iOS apps).
//
// The 24-word entropy and every other secret the app keeps (the AI provider's API key, the mining
// hub token) are encrypted with the person's password before anything is written to storage:
//
//   key = scrypt(password, salt, N, r = 8, p = 1)  →  AES-256-GCM
//
// The entropy blob uses exactly the keystore format of src/core/keys.ts (`EncryptedBlob`), so the
// CLI could open it too, and `makeBackupString` / `openBackupString` produce and read the same
// `COGITO1-…` backup strings as `cogito-wallet backup`. Only a Cogita wallet and the password can
// open them. Runs in any browser (WebCrypto + @noble/hashes scrypt) and in Node 20+ for the tests.

import { scryptAsync } from '@noble/hashes/scrypt.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import type { EncryptedBlob } from '../core/keys.ts';

export type { EncryptedBlob };

/** Backups use the CLI's cost (2^17, 128 MB) so they open everywhere. The on-device vault uses
 *  2^16 (64 MB), which phones handle comfortably; the CLI accepts both. */
export const BACKUP_N = 2 ** 17;
export const VAULT_N = 2 ** 16;
const R = 8;
const P = 1;
export const MIN_PASSWORD = 8;

/** A secret sealed with a key the app already derived (same salt as the entropy vault). */
export interface SealedBox { iv: string; ct: string; tag: string }

function subtle(): SubtleCrypto {
  const s = (globalThis.crypto as Crypto | undefined)?.subtle;
  if (!s) throw new Error('this browser has no Web Crypto (open the wallet over https, or update the app)');
  return s;
}

export async function deriveVaultKey(password: string, saltHex: string, N: number, onProgress?: (p: number) => void): Promise<CryptoKey> {
  const raw = await scryptAsync(password.normalize('NFKC'), hexToBytes(saltHex), { N, r: R, p: P, dkLen: 32, maxmem: 256 * 1024 * 1024 + 1024, onProgress });
  try {
    return await subtle().importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } finally {
    raw.fill(0);
  }
}

export async function seal(key: CryptoKey, plain: Uint8Array): Promise<SealedBox> {
  const iv = randomBytes(12);
  const out = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource));
  return { iv: bytesToHex(iv), ct: bytesToHex(out.subarray(0, out.length - 16)), tag: bytesToHex(out.subarray(out.length - 16)) };
}

export async function open(key: CryptoKey, box: SealedBox): Promise<Uint8Array> {
  if (!/^[0-9a-f]{24}$/.test(box?.iv ?? '') || !/^[0-9a-f]{32}$/.test(box?.tag ?? '') || !/^(?:[0-9a-f]{2})*$/.test(box?.ct ?? '')) throw new Error('damaged wallet data');
  const data = new Uint8Array([...hexToBytes(box.ct), ...hexToBytes(box.tag)]);
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: hexToBytes(box.iv) as BufferSource }, key, data as BufferSource));
  } catch {
    throw new Error('wrong password (or the wallet data was altered)');
  }
}

/** Same checks as src/core/keys.ts: a tampered blob must not make scrypt run for hours. */
export function blobProblem(b: EncryptedBlob): string | null {
  const hex = (v: unknown, len?: number) => typeof v === 'string' && /^[0-9a-f]*$/.test(v) && v.length % 2 === 0 && (len === undefined || v.length === len);
  if (!b || typeof b !== 'object') return 'not a keystore';
  if (b.kdf !== 'scrypt' || b.cipher !== 'aes-256-gcm') return 'unsupported keystore format';
  if (!Number.isSafeInteger(b.N) || b.N < 2 ** 14 || b.N > BACKUP_N || (b.N & (b.N - 1)) !== 0 || b.r !== R || b.p !== P) return 'unexpected keystore settings';
  if (!hex(b.salt, 32) || !hex(b.iv, 24) || !hex(b.tag, 32) || !hex(b.ct) || b.ct.length === 0 || b.ct.length > 2048) return 'damaged keystore';
  return null;
}

function checkPassword(password: string) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new Error(`password must be at least ${MIN_PASSWORD} characters`);
}

/** Encrypt the 32-byte entropy. Returns the blob to store and the key, kept in memory to seal other secrets. */
export async function createVault(entropyHex: string, password: string, N = VAULT_N, onProgress?: (p: number) => void): Promise<{ blob: EncryptedBlob; key: CryptoKey }> {
  checkPassword(password);
  if (!/^[0-9a-f]{64}$/.test(entropyHex)) throw new Error('entropy must be 32 bytes of hex');
  const salt = bytesToHex(randomBytes(16));
  const key = await deriveVaultKey(password, salt, N, onProgress);
  const box = await seal(key, hexToBytes(entropyHex));
  return { blob: { kdf: 'scrypt', N, r: R, p: P, salt, cipher: 'aes-256-gcm', ...box }, key };
}

export async function unlockVault(blob: EncryptedBlob, password: string, onProgress?: (p: number) => void): Promise<{ entropyHex: string; key: CryptoKey }> {
  const problem = blobProblem(blob);
  if (problem) throw new Error(`${problem}: the saved wallet was altered or is not a Cogita wallet`);
  const key = await deriveVaultKey(password, blob.salt, blob.N, onProgress);
  const plain = await open(key, { iv: blob.iv, ct: blob.ct, tag: blob.tag });
  if (plain.length !== 32) throw new Error('damaged wallet data');
  return { entropyHex: bytesToHex(plain), key };
}

export async function sealJson(key: CryptoKey, value: unknown): Promise<SealedBox> {
  return seal(key, new TextEncoder().encode(JSON.stringify(value)));
}

export async function openJson<T>(key: CryptoKey, box: SealedBox): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await open(key, box))) as T;
}

// ---------- COGITO1- backup strings (same format as src/core/keys.ts) ----------

const BACKUP_PREFIX = 'COGITO1-';

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): Uint8Array {
  const norm = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(norm + '='.repeat((4 - (norm.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function isBackupString(s: string): boolean {
  return typeof s === 'string' && s.trim().startsWith(BACKUP_PREFIX);
}

export async function makeBackupString(entropyHex: string, password: string, onProgress?: (p: number) => void): Promise<string> {
  const { blob } = await createVault(entropyHex, password, BACKUP_N, onProgress);
  return BACKUP_PREFIX + b64url(new Uint8Array([...hexToBytes(blob.salt), ...hexToBytes(blob.iv), ...hexToBytes(blob.tag), ...hexToBytes(blob.ct)]));
}

export async function openBackupString(backup: string, password: string, onProgress?: (p: number) => void): Promise<string> {
  let raw: Uint8Array;
  try {
    raw = unb64url(backup.trim().slice(BACKUP_PREFIX.length));
  } catch {
    throw new Error('backup string is damaged or incomplete');
  }
  if (!isBackupString(backup) || raw.length !== 16 + 12 + 16 + 32) throw new Error('backup string is damaged or incomplete');
  const blob: EncryptedBlob = {
    kdf: 'scrypt', N: BACKUP_N, r: R, p: P,
    salt: bytesToHex(raw.subarray(0, 16)), cipher: 'aes-256-gcm',
    iv: bytesToHex(raw.subarray(16, 28)), tag: bytesToHex(raw.subarray(28, 44)), ct: bytesToHex(raw.subarray(44)),
  };
  return (await unlockVault(blob, password, onProgress)).entropyHex;
}
