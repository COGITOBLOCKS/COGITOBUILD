// Keep your share of the chain's history and prove it (PARAMS.storage): an optional role with its own reward.
//
//   COGITO_STORAGE_SEED=<64 hex: the key's seed> npx tsx src/tools/storage-miner.ts --node https://node.example.com [--account cog87_…] [--dir ./storage] [--once]
//
// The seed is of the account's root key, or of a mining key registered to the account (it can prove storage and never move
// coins); with a mining key, give --account. On start it downloads the pieces the account keeps (about 1% of the history),
// checks each one against the root in the chain's headers, and then sends a storage proof whenever one is due.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import '../core/native-mldsa.ts';
import { bytesToHex, hexToBytes, keyPairFromSeed } from '../core/crypto.ts';
import { makeStorageProof, pieceRoot, piecesKept, rootFromPieceRoots, type EpochHistory } from '../core/history.ts';
import { buildTxFor, type Tx } from '../core/tx.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const NODE = arg('--node')?.replace(/\/$/, '');
const seed = process.env.COGITO_STORAGE_SEED ?? '';
if (!NODE || !/^https?:\/\//.test(NODE) || !/^[0-9a-f]{64}$/.test(seed)) {
  console.error('Set COGITO_STORAGE_SEED to the key\'s 64-hex seed and give --node https://<a Cogita node>.');
  process.exit(1);
}
const key = keyPairFromSeed(seed);
const account = arg('--account') ?? key.address;
const DIR = arg('--dir') ?? join(process.cwd(), 'storage');
mkdirSync(DIR, { recursive: true });

const get = async <T>(path: string): Promise<T> => {
  const r = await fetch(`${NODE}${path}`, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
};

interface Storage { on: boolean; proofEveryBlocks: number; epochs: (EpochHistory & { carriedAt: number })[] }
const roots = new Map<number, Uint8Array[]>();

/** Download and check what the account keeps of `epoch`, unless it is on disk already. */
async function sync(epoch: EpochHistory): Promise<void> {
  const rootsFile = join(DIR, `${epoch.epoch}.roots.json`);
  let list: Uint8Array[];
  if (existsSync(rootsFile)) list = (JSON.parse(readFileSync(rootsFile, 'utf8')) as string[]).map(hexToBytes);
  else list = (await get<{ roots: string[] }>(`/api/storage/epoch/${epoch.epoch}/roots`)).roots.map(hexToBytes);
  if (bytesToHex(rootFromPieceRoots(list)) !== epoch.root) throw new Error(`epoch ${epoch.epoch}: the node's piece roots do not match the chain`);
  writeFileSync(rootsFile, JSON.stringify(list.map(bytesToHex)));
  roots.set(epoch.epoch, list);
  for (const p of piecesKept(account, epoch.epoch)) {
    const file = join(DIR, `${epoch.epoch}-${p}.piece`);
    if (existsSync(file) && bytesToHex(pieceRoot(readFileSync(file))) === bytesToHex(list[p])) continue;
    const r = await fetch(`${NODE}/api/storage/epoch/${epoch.epoch}/piece/${p}`, { signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`piece ${p} of epoch ${epoch.epoch}: ${r.status}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytesToHex(pieceRoot(bytes)) !== bytesToHex(list[p])) throw new Error(`piece ${p} of epoch ${epoch.epoch} does not match its root`);
    writeFileSync(file, bytes);
    console.log(`kept piece ${p} of epoch ${epoch.epoch} (${bytes.length} bytes)`);
  }
}

const piece = (epoch: number, p: number): Uint8Array | null => {
  const file = join(DIR, `${epoch}-${p}.piece`);
  return existsSync(file) ? new Uint8Array(readFileSync(file)) : null;
};

/** One round: keep up with new epochs, then send a proof if one is due. */
async function round(): Promise<void> {
  const s = await get<Storage>('/api/storage');
  if (!s.on) return void console.log('the history store is not switched on on this node');
  for (const e of s.epochs) await sync(e);
  const status = await get<{ height: number; tipHash: string; genesisHash: string }>('/api/status');
  const stats = await get<{ lastHeight: number; count: number; paidUnits: number }>(`/api/storage/account/${account}`);
  if (stats.lastHeight && status.height + 1 - stats.lastHeight < s.proofEveryBlocks) return;
  const epochs = s.epochs.filter((e) => e.carriedAt <= status.height);
  const slices = makeStorageProof(status.tipHash, account, epochs, piece, (e) => roots.get(e) ?? null);
  if (!slices) return void console.log('the account keeps no pieces yet: wait for more epochs');
  const a = await get<{ nextNonce: number; rootKeyKnown: boolean }>(`/api/account/${account}`);
  const tx: Tx = buildTxFor(account, key, a.nextNonce, { type: 'storage_proof', height: status.height, slices }, status.genesisHash, { keyKnown: account !== key.address || a.rootKeyKnown });
  const r = (await (await fetch(`${NODE}/api/tx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tx) })).json()) as { ok: boolean; error?: string };
  console.log(r.ok ? `proof sent for block ${status.height} (proofs so far: ${stats.count})` : `proof refused: ${r.error}`);
}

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
