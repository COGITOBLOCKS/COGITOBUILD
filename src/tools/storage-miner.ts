// The storage helper: keep your share of the chain's history and prove it (PARAMS.storage). From the storage rule's height
// (PARAMS.storage.pledge.ruleFromHeight, about 10 January 2027) every miner needs it running, chat and hosted miners too:
// it runs on any computer that stays on, apart from where you mine. See docs/STORAGE-RULE.md.
//
//   First time:  npx tsx src/tools/storage-miner.ts --new-key --account cog87_… --pledge 500 --node https://cogitachain.com
//                It makes a helper key (it can prove storage, never move coins) and prints it: link it to your account
//                once (mining page → Validator tab → paste the key → Link node).
//   After that:  npx tsx src/tools/storage-miner.ts --account cog87_… --pledge 500 --node https://cogitachain.com
//
// --pledge is in MB, 100 to 2,000. The helper keeps 70% of it filled with pieces of the history, checks each piece against the
// root in the chain's headers, drops pieces it no longer keeps as the history grows, and sends a storage proof carrying the
// pledge about every 50 minutes (a proof counts for mining for an hour). COGITO_STORAGE_SEED=<64 hex> uses a key you have.
import { existsSync, mkdirSync, readdirSync, readFileSync, statfsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import '../core/native-mldsa.ts';
import { bytesToHex, generateKeyPair, hexToBytes, keyPairFromSeed } from '../core/crypto.ts';
import { keptFraction, makeStorageProof, pieceRoot, piecesKept, rootFromPieceRoots, type EpochHistory } from '../core/history.ts';
import { PARAMS } from '../core/params.ts';
import { buildTxFor, type Tx } from '../core/tx.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const NODE = (arg('--node') ?? 'https://cogitachain.com').replace(/\/$/, '');
const DIR = arg('--dir') ?? join(process.cwd(), 'storage');
if (!/^https?:\/\//.test(NODE)) {
  console.error('Give --node https://<a Cogita node>.');
  process.exit(1);
}
mkdirSync(DIR, { recursive: true });
const KEY_FILE = join(DIR, 'helper-key.json');

// The key: COGITO_STORAGE_SEED, or the helper key kept in the storage folder, or a new one with --new-key.
let seed = process.env.COGITO_STORAGE_SEED ?? '';
if (!seed && existsSync(KEY_FILE)) seed = (JSON.parse(readFileSync(KEY_FILE, 'utf8')) as { seed: string }).seed;
if (!seed && process.argv.includes('--new-key')) {
  const k = generateKeyPair();
  writeFileSync(KEY_FILE, JSON.stringify({ alg: k.alg, seed: k.seed, address: k.address, note: 'Storage helper key: proves storage, cannot move coins. Keep this file private.' }, null, 2), { mode: 0o600 });
  seed = k.seed;
}
if (!/^[0-9a-f]{64}$/.test(seed)) {
  console.error('No key: run once with --new-key, or set COGITO_STORAGE_SEED to a 64-hex seed.');
  process.exit(1);
}
const key = keyPairFromSeed(seed);
const account = arg('--account') ?? key.address;
const pledgeMb = Number(arg('--pledge') ?? 0);
if (!Number.isInteger(pledgeMb) || pledgeMb < 100 || pledgeMb > 2_000) {
  console.error('Give --pledge in MB, from 100 to 2000: the space this computer shares.');
  process.exit(1);
}
const pledge = pledgeMb * 1_000_000;
try {
  const fs = statfsSync(DIR);
  if (fs.bavail * fs.bsize < pledge) console.error(`Warning: ${DIR} has ${Math.floor((fs.bavail * fs.bsize) / 1e6)} MB free, less than the ${pledgeMb} MB pledged.`);
} catch { /* not every system reports free space */ }

const get = async <T>(path: string): Promise<T> => {
  const r = await fetch(`${NODE}${path}`, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
};

interface Storage { on: boolean; proofEveryBlocks: number; pledge: { proofValidBlocks: number; ruleFromHeight: number | null }; epochs: (EpochHistory & { carriedAt: number })[] }
const roots = new Map<number, Uint8Array[]>();
const file = (epoch: number, p: number) => join(DIR, `${epoch}-${p}.piece`);

/** Download and check what the account keeps of `epoch` at `fraction`, unless it is on disk already. */
async function sync(epoch: EpochHistory, fraction: number): Promise<void> {
  const rootsFile = join(DIR, `${epoch.epoch}.roots.json`);
  let list: Uint8Array[];
  if (existsSync(rootsFile)) list = (JSON.parse(readFileSync(rootsFile, 'utf8')) as string[]).map(hexToBytes);
  else list = (await get<{ roots: string[] }>(`/api/storage/epoch/${epoch.epoch}/roots`)).roots.map(hexToBytes);
  if (bytesToHex(rootFromPieceRoots(list)) !== epoch.root) throw new Error(`epoch ${epoch.epoch}: the node's piece roots do not match the chain`);
  writeFileSync(rootsFile, JSON.stringify(list.map(bytesToHex)));
  roots.set(epoch.epoch, list);
  for (const p of piecesKept(account, epoch.epoch, fraction)) {
    if (existsSync(file(epoch.epoch, p)) && bytesToHex(pieceRoot(readFileSync(file(epoch.epoch, p)))) === bytesToHex(list[p])) continue;
    const r = await fetch(`${NODE}/api/storage/epoch/${epoch.epoch}/piece/${p}`, { signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`piece ${p} of epoch ${epoch.epoch}: ${r.status}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    // Checked against the root in the chain's headers: a node cannot hand over a changed piece.
    if (bytesToHex(pieceRoot(bytes)) !== bytesToHex(list[p])) throw new Error(`piece ${p} of epoch ${epoch.epoch} does not match its root`);
    writeFileSync(file(epoch.epoch, p), bytes);
    console.log(`kept piece ${p} of epoch ${epoch.epoch} (${bytes.length} bytes)`);
  }
}

/** Pieces on disk that the account no longer keeps (the history grew): deleted, so the pledge stays about 70% full. */
function dropUnkept(epochs: EpochHistory[], fraction: number): void {
  const keep = new Set(epochs.flatMap((e) => piecesKept(account, e.epoch, fraction).map((p) => `${e.epoch}-${p}.piece`)));
  for (const f of readdirSync(DIR)) if (f.endsWith('.piece') && !keep.has(f)) unlinkSync(join(DIR, f));
}

const piece = (epoch: number, p: number): Uint8Array | null => (existsSync(file(epoch, p)) ? new Uint8Array(readFileSync(file(epoch, p))) : null);

/** One round: keep up with new epochs, then send a proof if one is due. */
async function round(): Promise<void> {
  const s = await get<Storage>('/api/storage');
  if (!s.on) return void console.log('the history store is not switched on on this node yet');
  const status = await get<{ height: number; tipHash: string; genesisHash: string; chainId: string }>('/api/status');
  if (status.chainId !== PARAMS.chainId) throw new Error(`the node runs chain ${status.chainId}, this helper ${PARAMS.chainId}: for a local devnet set COGITO_DEV_FAST=1`);
  const epochs = s.epochs.filter((e) => e.carriedAt <= status.height);
  const fraction = keptFraction(pledge, epochs);
  for (const e of epochs) await sync(e, fraction);
  dropUnkept(epochs, fraction);
  const stats = await get<{ lastHeight: number; count: number; pledge?: number }>(`/api/storage/account/${account}`);
  const every = Math.max(s.proofEveryBlocks, s.pledge.proofValidBlocks - 75);
  if (stats.lastHeight && stats.pledge === pledge && status.height + 1 - stats.lastHeight < every) return;
  const slices = makeStorageProof(status.tipHash, account, epochs, piece, (e) => roots.get(e) ?? null, fraction);
  if (!slices) return void console.log('the account keeps no pieces yet: wait for the first epoch');
  const a = await get<{ nextNonce: number; rootKeyKnown: boolean }>(`/api/account/${account}`);
  const tx: Tx = buildTxFor(account, key, a.nextNonce, { type: 'storage_proof', height: status.height, slices, pledge }, status.genesisHash, { keyKnown: account !== key.address || a.rootKeyKnown });
  const r = (await (await fetch(`${NODE}/api/tx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tx) })).json()) as { ok: boolean; error?: string };
  if (r.ok) console.log(`proof sent for block ${status.height}: ${pledgeMb} MB pledged, ${Math.round(fraction * 100)}% of the history kept`);
  else console.log(`proof refused: ${r.error}${account !== key.address ? `\nIf this helper key is not linked to ${account} yet: mining page → Validator tab → paste it → Link node:\n${key.publicKey}` : ''}`);
}

if (account !== key.address) console.log(`storage helper for ${account}, helper key ${key.address}\nLink it once (mining page → Validator tab → paste it → Link node):\n${key.publicKey}\n`);
const once = process.argv.includes('--once');
for (;;) {
  try {
    await round();
  } catch (e) {
    console.error((e as Error).message);
    if (once) process.exit(1);
  }
  if (once) break;
  await new Promise((r) => setTimeout(r, 20_000));
}
