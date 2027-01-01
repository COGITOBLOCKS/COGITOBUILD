// Private transfers (PARAMS.privacy, docs/PRIVATE-TRANSFERS.md) from the command line. Testnet only.
//
//   COGITO_PRIVATE_SEED=<64 hex: root key seed> npx tsx src/tools/private.ts deposit --node <url> --pool 0 --note note.json [--viewer <viewing public key>]
//   npx tsx src/tools/private.ts withdraw --node <url> --note note.json --to cog87_…
//   npx tsx src/tools/private.ts viewkey --out view.json
//   npx tsx src/tools/private.ts open --key view.json --sealed <hex>
//
// deposit writes a new note to --note (it refuses to overwrite one): the note is the only way to get the coins back, so keep
// it safe. withdraw sends from a new account made for it, which needs no coins, because the fee comes out of the pool amount;
// it proves against the newest pool root that is old enough, so it may have to wait for minDelayBlocks. On a dev node started
// with COGITO_DEV_FAST=1, run this with it too, so both use the same chain id.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import '../core/native-mldsa.ts';
import { generateKeyPair, isAddress, keyPairFromSeed } from '../core/crypto.ts';
import { newNote, newViewingKey, openAsViewer, sealForViewer, withdrawalBinding } from '../core/private.ts';
import { PARAMS } from '../core/params.ts';
import { buildTx } from '../core/tx.ts';
import { noteCommitment, proveWithdrawal } from '../node/private.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const command = process.argv[2];
const NODE = arg('--node')?.replace(/\/$/, '');
const fail = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const get = async <T>(path: string): Promise<T> => {
  const r = await fetch(`${NODE}${path}`, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
};
const send = async (tx: unknown) =>
  (await (await fetch(`${NODE}/api/tx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tx) })).json()) as { ok: boolean; hash?: string; error?: string };

interface Note { pool: number; ns: string; s: string; commitment: string }
interface Pool { units: number; deposits: number; roots: { root: string; height: number; leaves: number }[] }

if (command === 'viewkey') {
  const out = arg('--out') ?? fail('give --out <file>');
  if (existsSync(out)) fail(`${out} exists: not overwriting it`);
  const k = newViewingKey();
  writeFileSync(out, JSON.stringify(k), { mode: 0o600 });
  console.log(`viewing key written to ${out}; share only its public key:\n${k.publicKey}`);
} else if (command === 'open') {
  const key = JSON.parse(readFileSync(arg('--key') ?? fail('give --key <file>'), 'utf8')) as { secretKey: string };
  const plain = openAsViewer(key.secretKey, arg('--sealed') ?? fail('give --sealed <hex>'));
  console.log(plain ? new TextDecoder().decode(plain) : 'this note is not for this viewing key');
} else if (command === 'deposit' || command === 'withdraw') {
  if (!NODE || !/^https?:\/\//.test(NODE)) fail('give --node https://<a Cogita node>');
  const file = arg('--note') ?? fail('give --note <file>');
  const status = await get<{ height: number; genesisHash: string }>('/api/status');
  if (command === 'deposit') {
    const seed = process.env.COGITO_PRIVATE_SEED ?? '';
    if (!/^[0-9a-f]{64}$/.test(seed)) fail('set COGITO_PRIVATE_SEED to the root key\'s 64-hex seed');
    if (existsSync(file)) fail(`${file} exists: not overwriting a note`);
    const pool = Number(arg('--pool') ?? fail('give --pool <n>'));
    const key = keyPairFromSeed(seed);
    const secret = newNote();
    const { commitment } = noteCommitment(secret);
    const note: Note = { pool, ...secret, commitment };
    writeFileSync(file, JSON.stringify(note), { mode: 0o600 });
    const viewer = arg('--viewer');
    const a = await get<{ nextNonce: number; rootKeyKnown: boolean }>(`/api/account/${key.address}`);
    const payload = { type: 'private_deposit' as const, pool, commitment, ...(viewer ? { note: sealForViewer(viewer, new TextEncoder().encode(JSON.stringify(note))) } : {}) };
    const r = await send(buildTx(key, a.nextNonce, payload, status.genesisHash, { keyKnown: a.rootKeyKnown }));
    if (!r.ok) rmSync(file); // nothing was deposited, so the note is worth nothing
    console.log(r.ok ? `deposit sent (${r.hash}); note saved in ${file}` : `deposit refused: ${r.error}`);
  } else {
    const to = arg('--to') ?? fail('give --to <address>');
    if (!isAddress(to)) fail('not a Cogita address');
    const note = JSON.parse(readFileSync(file, 'utf8')) as Note;
    const info = await get<Pool & { minDelayBlocks?: number }>(`/api/private/pool/${note.pool}`);
    const { minDelayBlocks } = await get<{ minDelayBlocks: number }>('/api/private');
    const { leaves } = await get<{ leaves: string[] }>(`/api/private/pool/${note.pool}/leaves`);
    const index = leaves.indexOf(note.commitment);
    if (index < 0) fail('this note is not in the pool yet');
    // The newest root that covers the deposit and is old enough.
    const usable = info.roots.filter((r) => r.leaves > index && status.height + 1 - r.height >= minDelayBlocks).at(-1);
    if (!usable) fail(`no root old enough yet: try again after ${minDelayBlocks} blocks`);
    const sender = generateKeyPair();
    const w = proveWithdrawal(note, index, leaves.slice(0, usable!.leaves), withdrawalBinding(PARAMS.chainId, note.pool, to, sender.address));
    if (w.root !== usable!.root) fail('the node\'s deposits do not match its root');
    const r = await send(buildTx(sender, 0, { type: 'private_withdraw', pool: note.pool, root: w.root, nullifier: w.nullifier, to, proof: w.proof }, status.genesisHash));
    console.log(r.ok ? `withdrawal sent (${r.hash})` : `withdrawal refused: ${r.error}`);
  }
} else {
  fail('commands: deposit, withdraw, viewkey, open (see the top of this file)');
}
