// What the wallet app keeps on the device (localStorage in the page, the extension and the phone
// apps' web views). Everything secret is encrypted with the person's password (vault.ts): the
// 24-word entropy in `vault`, and the AI provider settings and mining hub token in `secrets`.

import { isAddress } from '../core/crypto.ts';
import type { EncryptedBlob, SealedBox } from './vault.ts';
import type { LlmSettings } from './llm.ts';

export const STORE_KEY = 'cogita.wallet.v1';

export interface Secrets {
  llm?: LlmSettings;
  /** Mining hub token: lets the hub mine for this account and lets connected AI apps file requests. */
  hubToken?: string;
}

export interface Stored {
  v: 1;
  /** Public: shown on the lock screen. */
  account: string;
  vault: EncryptedBlob;
  secrets?: SealedBox;
  prefs: { lockMinutes?: number; node?: string };
}

export interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export function loadStored(kv: KeyValue): Stored | null {
  try {
    const s = JSON.parse(kv.getItem(STORE_KEY) ?? 'null');
    if (!s || s.v !== 1 || !isAddress(s.account) || !s.vault || typeof s.vault !== 'object') return null;
    return { ...s, prefs: s.prefs && typeof s.prefs === 'object' ? s.prefs : {} };
  } catch {
    return null;
  }
}

export function saveStored(kv: KeyValue, s: Stored): void {
  kv.setItem(STORE_KEY, JSON.stringify(s));
}

/** Nothing readable is left behind: no words, no keys, no API keys, no token in plain text. */
export function plainTextLeaks(raw: string, entropyHex: string, secrets: Secrets): string[] {
  const out: string[] = [];
  if (raw.includes(entropyHex)) out.push('entropy');
  if (secrets.llm?.apiKey && raw.includes(secrets.llm.apiKey)) out.push('apiKey');
  if (secrets.hubToken && raw.includes(secrets.hubToken)) out.push('hubToken');
  return out;
}
