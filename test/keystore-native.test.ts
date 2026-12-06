// Node keys encrypted at rest (keystore.ts) and hardened OpenSSL signing (native-mldsa.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadNodeKeys, saveNodeKeys, passwordProtector, chooseProtector, type Protector, type NodeKeys } from '../src/node/keystore.ts';
import { keyPairFromSeed, setMLDSABackend, sign, verify, mldsaBackendName, type MLDSABackend } from '../src/core/crypto.ts';
import { seedOnlyPkcs8, nativeStatus, enableNativeMLDSA } from '../src/core/native-mldsa.ts';
import { ml_dsa87, ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { buildTx, checkTxStateless } from '../src/core/tx.ts';

const KEYS: NodeKeys = { validator: { alg: 'ML-DSA-87', seed: '1'.repeat(64) }, faucet: { alg: 'ML-DSA-87', seed: '2'.repeat(64) } };
const dir = () => mkdtempSync(join(tmpdir(), 'cogito-keys-'));
/** Stand-in for Windows DPAPI, so the DPAPI code path can be tested on any OS. */
const fakeDpapi: Protector = {
  name: 'fake DPAPI', format: 'dpapi-v1',
  protect: (b) => Buffer.from(b.map((x) => x ^ 0x5a)).toString('base64'),
  unprotect: (s) => Buffer.from(Buffer.from(s, 'base64').map((x) => x ^ 0x5a)),
};

test('keystore: a plain keys.json is migrated to protected storage and deleted', () => {
  for (const p of [passwordProtector('node-pass-123'), fakeDpapi]) {
    const d = dir();
    writeFileSync(join(d, 'keys.json'), JSON.stringify(KEYS));
    const logs: string[] = [];
    assert.deepEqual(loadNodeKeys(d, p, (m) => logs.push(m)), KEYS);
    assert.equal(existsSync(join(d, 'keys.json')), false, `${p.name}: plain copy removed`);
    assert.ok(existsSync(join(d, 'keys.protected.json')));
    assert.ok(!readFileSync(join(d, 'keys.protected.json'), 'utf8').includes('1111111111'), 'seed not visible on disk');
    assert.match(logs.join('\n'), /now protected/);
    assert.deepEqual(loadNodeKeys(d, p), KEYS, 'reads back on the next start');
  }
});

test('keystore: wrong password fails clearly; restoring a backup re-protects it', () => {
  const d = dir();
  saveNodeKeys(d, KEYS, passwordProtector('right-password'));
  assert.throws(() => loadNodeKeys(d, passwordProtector('wrong-password')), /cannot decrypt.*restore from your backup/s);
  assert.throws(() => loadNodeKeys(d, null), /set COGITO_KEYS_PASSWORD/);
  // Restore: remove the protected file, drop the plain backup in, start again.
  unlinkSync(join(d, 'keys.protected.json'));
  writeFileSync(join(d, 'keys.json'), JSON.stringify(KEYS));
  assert.deepEqual(loadNodeKeys(d, passwordProtector('new-password')), KEYS);
  assert.equal(existsSync(join(d, 'keys.json')), false);
});

test('keystore: never loses keys when protection fails or files disagree', () => {
  const broken: Protector = { name: 'broken', format: 'dpapi-v1', protect: () => { throw new Error('no powershell'); }, unprotect: () => Buffer.alloc(0) };
  const d = dir();
  writeFileSync(join(d, 'keys.json'), JSON.stringify(KEYS));
  const logs: string[] = [];
  assert.deepEqual(loadNodeKeys(d, broken, (m) => logs.push(m)), KEYS);
  assert.ok(existsSync(join(d, 'keys.json')), 'plain file kept when protection fails');
  assert.match(logs.join('\n'), /could not protect/);
  // Same keys in both files: the plain copy is dropped. Different keys: refuse to guess.
  const d2 = dir();
  saveNodeKeys(d2, KEYS, fakeDpapi);
  writeFileSync(join(d2, 'keys.json'), JSON.stringify(KEYS));
  loadNodeKeys(d2, fakeDpapi);
  assert.equal(existsSync(join(d2, 'keys.json')), false);
  writeFileSync(join(d2, 'keys.json'), JSON.stringify({ ...KEYS, faucet: { alg: 'ML-DSA-87', seed: '3'.repeat(64) } }));
  assert.throws(() => loadNodeKeys(d2, fakeDpapi), /exist and differ/);
});

test('keystore: Windows uses DPAPI, a password works anywhere, and it can be switched off', () => {
  assert.equal(chooseProtector({}, 'win32')?.format, 'dpapi-v1');
  assert.equal(chooseProtector({}, 'linux'), null);
  assert.equal(chooseProtector({ COGITO_KEYS_PASSWORD: 'x' }, 'linux')?.format, 'scrypt-v1');
  assert.equal(chooseProtector({ COGITO_KEYS_PROTECT: '0' }, 'win32'), null);
});

test('native signing: seed-only PKCS#8 matches OpenSSL byte for byte', () => {
  // OpenSSL 3.5's own PKCS#8 export of an ML-DSA-87 key made from seed 00×32 (checked with pyca/cryptography 50).
  assert.equal(seedOnlyPkcs8('ML-DSA-87', new Uint8Array(32)).toString('hex'), '3034020100300b06096086480165030403130422802000' + '00'.repeat(31));
  assert.equal(seedOnlyPkcs8('ML-DSA-65', new Uint8Array(32).fill(0xcd)).toString('hex'), '3034020100300b0609608648016503040312' + '04228020' + 'cd'.repeat(32));
});

test('signing backend hook: same keys and addresses, signatures accepted, safe to switch off', () => {
  const seed = 'ab'.repeat(32);
  const plain = keyPairFromSeed(seed);
  // A stand-in backend (noble underneath) exercising the seed-only path the OpenSSL backend uses.
  const S = { 'ML-DSA-87': ml_dsa87, 'ML-DSA-65': ml_dsa65 } as const;
  const fake: MLDSABackend = {
    name: 'test backend',
    publicKeyFromSeed: (alg, sd) => S[alg].keygen(sd).publicKey,
    signWithSeed: (alg, sd, msg) => S[alg].sign(msg, S[alg].keygen(sd).secretKey),
  };
  setMLDSABackend(fake);
  try {
    assert.equal(mldsaBackendName(), 'test backend');
    const k = keyPairFromSeed(seed);
    assert.equal(k.address, plain.address);
    assert.equal(k.publicKey, plain.publicKey);
    assert.match(k.secretKey, /^seed:/);
    const msg = new TextEncoder().encode('hello');
    assert.ok(verify(k.alg, k.publicKey, msg, sign(k.alg, k.secretKey, msg)));
    const tx = buildTx(k, 0, { type: 'transfer', to: plain.address, amount: 1 }, 'aa'.repeat(32));
    assert.equal(checkTxStateless({ ...tx, chainId: tx.chainId }), null);
    setMLDSABackend(null);
    // A key made while the backend was on still signs after it is switched off.
    assert.ok(verify(k.alg, k.publicKey, msg, sign(k.alg, k.secretKey, msg)));
  } finally {
    setMLDSABackend(null);
    enableNativeMLDSA(); // back to whatever this runtime supports
  }
});

test('native OpenSSL signing passes its self-test when the runtime has ML-DSA', { skip: !nativeStatus.enabled && `not available here: ${(nativeStatus as { reason: string }).reason}` }, () => {
  assert.equal(nativeStatus.enabled, true);
});
