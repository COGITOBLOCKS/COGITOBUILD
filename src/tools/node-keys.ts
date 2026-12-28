#!/usr/bin/env -S npx tsx
// Manage the validator node's own keys (validator + faucet), which are stored encrypted at rest.
//
//   COGITO_DATA=<data folder> npx tsx src/tools/node-keys.ts status
//   COGITO_DATA=<data folder> npx tsx src/tools/node-keys.ts export <file>   plain backup copy (keep it offline!)
//   COGITO_KEYS_PASSWORD=<old> COGITO_NEW_KEYS_PASSWORD=<new> ... node-keys.ts rekey   re-encrypt with a new password
//     (the node reads its keys only at start-up, so this is safe while it runs; `sudo cogito rotate-password` does it all)
//
// On Windows the keys open only for the same user on the same computer (DPAPI), so a backup made with
// `export` is what lets you move the testnet to another machine or survive a reinstall.

import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chooseProtector, loadNodeKeys, passwordProtector, saveNodeKeys } from '../node/keystore.ts';
import { keyPairFromSeed } from '../core/crypto.ts';

const DATA = process.env.COGITO_DATA ?? join(process.cwd(), 'data');
const [cmd, arg] = process.argv.slice(2);

const keys = loadNodeKeys(DATA, undefined, (m) => console.log(m));
if (!keys) {
  console.error(`No node keys in ${DATA}.`);
  process.exit(1);
}
const p = chooseProtector();
if (cmd === 'export') {
  if (!arg) { console.error('usage: node-keys.ts export <file>'); process.exit(1); }
  const out = resolve(arg);
  if (existsSync(out)) { console.error(`${out} already exists; choose a new file name.`); process.exit(1); }
  writeFileSync(out, JSON.stringify(keys, null, 2), { mode: 0o600 });
  console.log(`Wrote a PLAIN backup of the node keys to ${out}.`);
  console.log('Keep it offline (USB stick, password manager). Anyone with it can sign blocks and spend the faucet.');
  console.log(`To restore on any computer: put it in the data folder as keys.json (and remove keys.protected.json) and start the node.`);
} else if (cmd === 'rekey') {
  const next = process.env.COGITO_NEW_KEYS_PASSWORD;
  if (!next || next.length < 16) { console.error('Set COGITO_NEW_KEYS_PASSWORD (at least 16 characters).'); process.exit(1); }
  const np = passwordProtector(next);
  saveNodeKeys(DATA, keys, np); // proves it can read the new file back before replacing the old one
  const again = loadNodeKeys(DATA, np);
  if (JSON.stringify(again) !== JSON.stringify(keys)) { console.error('Re-encrypted keys did not read back the same.'); process.exit(1); }
  console.log('Node keys re-encrypted with the new password (keys.protected.json).');
} else {
  console.log(`Data folder:  ${DATA}`);
  console.log(`Stored as:    ${existsSync(join(DATA, 'keys.protected.json')) ? `keys.protected.json, encrypted with ${p?.name ?? 'DPAPI'}` : 'keys.json (PLAIN TEXT)'}`);
  console.log(`Validator:    ${keyPairFromSeed(keys.validator.seed, keys.validator.alg).address}`);
  console.log(`Faucet:       ${keyPairFromSeed(keys.faucet.seed, keys.faucet.alg).address}`);
}
