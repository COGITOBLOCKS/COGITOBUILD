// The validator's own keys (validator + faucet seeds), protected at rest.
//
// Before v0.5 they lived in plain text in <data>/keys.json: any program running as the same user could
// read them. Now they are stored encrypted in <data>/keys.protected.json:
//   - Windows: DPAPI (CurrentUser). Only this Windows account on this computer can decrypt; no
//     password to type, so the node still restarts on its own.
//   - Elsewhere: scrypt + AES-256-GCM with COGITO_KEYS_PASSWORD (set it in the service environment).
//   - Neither available (Linux without a password) or COGITO_KEYS_PROTECT=0: plain keys.json, as before.
//
// An existing keys.json is migrated on start-up: encrypted, decrypted again and compared, and only
// then deleted. Your offline backup of keys.json stays valid: to restore, delete keys.protected.json,
// put keys.json in the data folder and start the node (it is protected again automatically).
// `npx tsx src/tools/node-keys.ts export <file>` writes a plain backup copy.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encryptSecret, decryptSecret } from '../core/keys.ts';
import type { SigAlg } from '../core/crypto.ts';

export interface NodeKeys {
  validator: { alg: SigAlg; seed: string };
  faucet: { alg: SigAlg; seed: string };
}

export interface Protector {
  name: string;
  format: 'dpapi-v1' | 'scrypt-v1';
  protect(plain: Buffer): string;
  unprotect(stored: string): Buffer;
}

interface StoredFile {
  format: Protector['format'];
  data: string;
}

// ---- Windows DPAPI through PowerShell (plaintext travels over stdin, never on a command line) ----
const DPAPI_ENTROPY = 'cogito-node-keys-v1';
function dpapi(op: 'Protect' | 'Unprotect', inputB64: string): string {
  const script = [
    'Add-Type -AssemblyName System.Security',
    '$b = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())',
    `$e = [Text.Encoding]::UTF8.GetBytes('${DPAPI_ENTROPY}')`,
    `$o = [Security.Cryptography.ProtectedData]::${op}($b, $e, [Security.Cryptography.DataProtectionScope]::CurrentUser)`,
    '[Console]::Out.Write([Convert]::ToBase64String($o))',
  ].join('; ');
  return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
    input: inputB64, encoding: 'utf8', windowsHide: true, timeout: 60_000,
  }).trim();
}
export const dpapiProtector: Protector = {
  name: 'Windows DPAPI (this user on this computer)',
  format: 'dpapi-v1',
  protect: (plain) => dpapi('Protect', plain.toString('base64')),
  unprotect: (stored) => Buffer.from(dpapi('Unprotect', stored), 'base64'),
};

export function passwordProtector(password: string): Protector {
  return {
    name: 'password (scrypt + AES-256-GCM)',
    format: 'scrypt-v1',
    protect: (plain) => JSON.stringify(encryptSecret(new Uint8Array(plain), password)),
    unprotect: (stored) => Buffer.from(decryptSecret(JSON.parse(stored), password)),
  };
}

/** The protector for this machine, or null for plain storage. */
export function chooseProtector(env: Record<string, string | undefined> = process.env, platform = process.platform): Protector | null {
  if (env.COGITO_KEYS_PROTECT === '0') return null;
  if (env.COGITO_KEYS_PASSWORD) return passwordProtector(env.COGITO_KEYS_PASSWORD);
  if (platform === 'win32') return dpapiProtector;
  return null;
}

const plainPath = (dir: string) => join(dir, 'keys.json');
const protectedPath = (dir: string) => join(dir, 'keys.protected.json');

function toStored(p: Protector, keys: NodeKeys): StoredFile {
  return { format: p.format, data: p.protect(Buffer.from(JSON.stringify(keys))) };
}

function fromStored(p: Protector | null, f: StoredFile): NodeKeys {
  // The file says how it was protected; DPAPI needs no password, scrypt needs COGITO_KEYS_PASSWORD.
  const use = p && p.format === f.format ? p : f.format === 'dpapi-v1' ? dpapiProtector : null;
  if (!use) throw new Error('keys.protected.json is password-protected: set COGITO_KEYS_PASSWORD');
  return JSON.parse(use.unprotect(f.data).toString('utf8'));
}

function valid(k: NodeKeys): boolean {
  return !!k && /^[0-9a-f]{64}$/.test(k.validator?.seed ?? '') && /^[0-9a-f]{64}$/.test(k.faucet?.seed ?? '');
}

/** Write keys, protected when possible. Returns where they went. */
export function saveNodeKeys(dir: string, keys: NodeKeys, p: Protector | null = chooseProtector()): string {
  if (p) {
    const stored = toStored(p, keys);
    // Prove we can read it back before relying on it.
    if (JSON.stringify(fromStored(p, stored)) !== JSON.stringify(keys)) throw new Error('key protection round-trip failed');
    const tmp = `${protectedPath(dir)}.tmp`;
    writeFileSync(tmp, JSON.stringify(stored, null, 2), { mode: 0o600 });
    renameSync(tmp, protectedPath(dir));
    return protectedPath(dir);
  }
  writeFileSync(plainPath(dir), JSON.stringify(keys, null, 2), { mode: 0o600 });
  return plainPath(dir);
}

/**
 * Read the node keys, migrating a plain keys.json to protected storage when this machine supports it.
 * Returns null when there are no keys yet.
 */
export function loadNodeKeys(dir: string, p: Protector | null = chooseProtector(), log: (m: string) => void = () => {}): NodeKeys | null {
  const prot = protectedPath(dir), plain = plainPath(dir);
  if (existsSync(prot)) {
    let keys: NodeKeys;
    try {
      keys = fromStored(p, JSON.parse(readFileSync(prot, 'utf8')));
    } catch (e) {
      throw new Error(`cannot decrypt ${prot} (${(e as Error).message}). It only opens for the same Windows user on the same computer, or with the same COGITO_KEYS_PASSWORD. To restore from your backup: delete keys.protected.json, copy your backed-up keys.json into ${dir} and start again.`);
    }
    if (!valid(keys)) throw new Error(`${prot} does not contain valid keys`);
    if (existsSync(plain)) {
      const other = JSON.parse(readFileSync(plain, 'utf8')) as NodeKeys;
      if (JSON.stringify(other) !== JSON.stringify(keys)) throw new Error(`both ${plain} and ${prot} exist and differ; remove the one you don't want`);
      unlinkSync(plain); // same keys, already protected: drop the plain copy
      log('removed the plain keys.json (the same keys are already protected)');
    }
    return keys;
  }
  if (!existsSync(plain)) return null;
  const keys = JSON.parse(readFileSync(plain, 'utf8')) as NodeKeys;
  if (!valid(keys)) throw new Error(`${plain} does not contain valid keys`);
  if (p) {
    try {
      saveNodeKeys(dir, keys, p);
      // Read the protected file back from disk and compare before deleting the plain one.
      const again = fromStored(p, JSON.parse(readFileSync(prot, 'utf8')));
      if (JSON.stringify(again) !== JSON.stringify(keys)) throw new Error('protected copy does not match');
      unlinkSync(plain);
      log(`node keys are now protected with ${p.name} (keys.protected.json); your offline backup of keys.json is still valid`);
    } catch (e) {
      if (existsSync(prot) && existsSync(plain)) unlinkSync(prot);
      log(`warning: could not protect the node keys (${(e as Error).message}); keeping keys.json as it is`);
    }
  } else {
    log('warning: node keys are stored in plain text (keys.json). Set COGITO_KEYS_PASSWORD to encrypt them.');
  }
  return keys;
}
