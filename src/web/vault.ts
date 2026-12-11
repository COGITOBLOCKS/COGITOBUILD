// Password encryption for the browser wallet (/mine).
//
// The wallet's secret (the 32-byte entropy behind the 24 recovery words) is never written to
// browser storage in the clear. It is sealed with a password the person chooses:
//   key  = PBKDF2-HMAC-SHA256(password, random 16-byte salt, 600,000 rounds) -> AES-256 key
//   box  = AES-256-GCM(key, random 12-byte nonce, secret, additional data = label + account)
// Only the sealed box, salt, nonce and round count are stored. Opening it needs the password,
// and the additional data ties the box to one account, so a box copied onto another wallet's
// record fails to open. Everything uses the browser's built-in WebCrypto (crypto.subtle).

export interface Vault {
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string; // hex
  iv: string; // hex
  ct: string; // hex: AES-GCM ciphertext followed by its 16-byte tag
}

export const VAULT_ITERATIONS = 600_000;
export const MIN_PASSWORD = 8;
const LABEL = 'COGITA_BROWSER_WALLET_V1|';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
function unhex(s: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})*$/.test(s)) throw new Error('bad hex');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('This browser cannot encrypt here. Open the page over https (or on localhost).');
  return s;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Seal the wallet secret (hex) for one account with a password. */
export async function sealSecret(secretHex: string, password: string, account: string, iter = VAULT_ITERATIONS): Promise<Vault> {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iter);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(LABEL + account) }, key, unhex(secretHex)));
  return { kdf: 'PBKDF2-SHA256', iter, salt: hex(salt), iv: hex(iv), ct: hex(ct) };
}

/** Open a sealed secret. Throws "Wrong password" when the password (or the account) does not match. */
export async function openSecret(v: Vault, password: string, account: string): Promise<string> {
  if (!isVault(v)) throw new Error('This saved wallet is damaged. Restore it with your 24 words.');
  const key = await deriveKey(password, unhex(v.salt), v.iter);
  try {
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: unhex(v.iv), additionalData: new TextEncoder().encode(LABEL + account) }, key, unhex(v.ct));
    return hex(new Uint8Array(pt));
  } catch {
    throw new Error('Wrong password');
  }
}

export function isVault(v: unknown): v is Vault {
  const o = v as Vault;
  return !!o && o.kdf === 'PBKDF2-SHA256' && Number.isInteger(o.iter) && o.iter >= 100_000 && o.iter <= 10_000_000
    && typeof o.salt === 'string' && /^[0-9a-f]{32}$/.test(o.salt)
    && typeof o.iv === 'string' && /^[0-9a-f]{24}$/.test(o.iv)
    && typeof o.ct === 'string' && /^[0-9a-f]{34,}$/.test(o.ct) && o.ct.length % 2 === 0;
}
