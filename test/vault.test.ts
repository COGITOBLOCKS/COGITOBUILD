import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isVault, openSecret, sealSecret } from '../src/web/vault.ts';

const SECRET = 'a1'.repeat(32);
const ACCOUNT = 'cog87_example';
const FAST = 100_000; // the lowest round count isVault accepts, to keep the test quick

test('browser wallet: the secret is sealed with the password and opens only with it', async () => {
  const v = await sealSecret(SECRET, 'correct horse', ACCOUNT, FAST);
  assert.ok(isVault(v));
  assert.ok(!JSON.stringify(v).includes(SECRET), 'the stored record must not contain the secret');
  assert.equal(await openSecret(v, 'correct horse', ACCOUNT), SECRET);
  await assert.rejects(openSecret(v, 'wrong horse!', ACCOUNT), /Wrong password/);
  await assert.rejects(openSecret(v, 'correct horse', 'cog87_other'), /Wrong password/, 'a box is tied to its account');
  const again = await sealSecret(SECRET, 'correct horse', ACCOUNT, FAST);
  assert.notEqual(again.ct, v.ct, 'a fresh salt and nonce every time');
});

test('browser wallet: short passwords and damaged records are refused', async () => {
  await assert.rejects(sealSecret(SECRET, 'short', ACCOUNT, FAST), /at least 8/);
  const v = await sealSecret(SECRET, 'correct horse', ACCOUNT, FAST);
  assert.equal(isVault({ ...v, iter: 10 }), false);
  assert.equal(isVault({ ...v, salt: 'zz' }), false);
  const flipped = { ...v, ct: (v.ct[0] === '0' ? '1' : '0') + v.ct.slice(1) };
  await assert.rejects(openSecret(flipped, 'correct horse', ACCOUNT), /Wrong password/);
});

test('browser wallet: the mining page never writes the open secret to storage', () => {
  const src = readFileSync(new URL('../src/web/mine.ts', import.meta.url), 'utf8');
  // Everything written to localStorage goes through save(), which copies only these fields.
  assert.match(src, /const out: Saved = \{ v: 2, account: s\.account, vault: s\.vault, token: s\.token, model: s\.model \};/);
  assert.equal((src.match(/localStorage\.setItem\(/g) ?? []).length, 1);
  assert.doesNotMatch(src, /sessionStorage/);
});
