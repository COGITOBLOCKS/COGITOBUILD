// Talking to a Cogita node from the wallet app, and signing transactions in the wallet.
// The root key is derived from the 24-word entropy only in this process and never leaves it.

import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { keyPairFromSeed, sha3Bytes, sign, type KeyPair } from '../core/crypto.ts';
import { signingBytes, type TxPayload, type UnsignedTx } from '../core/tx.ts';

/** Same derivation as src/core/keys.ts deriveKey(entropy, 'root') (that module needs node:crypto). */
export function rootKeyFromEntropy(entropyHex: string): KeyPair {
  const label = new TextEncoder().encode('COGITO_KEY_V1|root|');
  return keyPairFromSeed(bytesToHex(sha3Bytes(new Uint8Array([...label, ...hexToBytes(entropyHex)]))), 'ML-DSA-87');
}

export const DEFAULT_NODE = 'https://cogitachain.com';
export const UNIT = 1_000_000;

/** "12.5" → 12_500_000 units. Refuses more than 6 decimals, zero, negatives and nonsense. */
export function toUnits(amount: unknown): number {
  const s = String(amount ?? '').trim().replace(/,/g, '').replace(/\s*cogita$/i, '');
  if (!/^\d+(\.\d{1,6})?$/.test(s)) throw new Error(`"${String(amount)}" is not an amount of COGITA (use a number with at most 6 decimals)`);
  const [whole, frac = ''] = s.split('.');
  const units = Number(whole) * UNIT + Number(frac.padEnd(6, '0'));
  if (!Number.isSafeInteger(units) || units <= 0) throw new Error('the amount must be more than 0');
  return units;
}

export function fromUnits(units: number): string {
  return (units / UNIT).toLocaleString('en-US', { maximumFractionDigits: 6 });
}

export class NodeApi {
  constructor(public readonly base: string, private readonly fetchImpl: typeof fetch = (...a) => fetch(...a)) {}

  url(path: string): string {
    return `${this.base.replace(/\/+$/, '')}${path}`;
  }

  async get<T = any>(path: string): Promise<T> {
    return this.call<T>(path);
  }

  async post<T = any>(path: string, body: unknown): Promise<T> {
    return this.call<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.url(path), { cache: 'no-store', ...init, signal: AbortSignal.timeout(20_000) });
    } catch (e) {
      throw new Error(`cannot reach the Cogita node at ${this.base} (${(e as Error).message})`);
    }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j?.ok === false) throw new Error(j?.error ?? `node returned ${res.status}`);
    return j as T;
  }

  /** Sign `payload` with the root key and submit it. */
  async sendTx(key: KeyPair, payload: TxPayload): Promise<{ hash: string }> {
    const [acct, status] = await Promise.all([this.get(`/api/account/${key.address}`), this.get('/api/status')]);
    const unsigned: UnsignedTx = {
      chainId: status.chainId, genesis: status.genesisHash, from: key.address, alg: key.alg,
      publicKey: acct.rootKeyKnown ? undefined : key.publicKey,
      nonce: acct.nextNonce, timestamp: Date.now(), payload,
    };
    return this.post<{ hash: string }>('/api/tx', { ...unsigned, signature: sign(key.alg, key.secretKey, signingBytes(unsigned)) });
  }

  /** Wait until a transaction is in a block. Returns false if it is still pending after `ms`. */
  async waitTx(hash: string, ms = 90_000): Promise<boolean> {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const t = await this.get(`/api/tx/${hash}`).catch(() => null);
      if (t?.status === 'confirmed') return true;
      await new Promise((r) => setTimeout(r, 2000));
    }
    return false;
  }

  async resolve(q: string): Promise<{ address: string; name: string | null }> {
    const s = String(q ?? '').trim();
    if (!s) throw new Error('enter an address or a name.cog');
    return this.get(`/api/resolve/${encodeURIComponent(s)}`);
  }
}
