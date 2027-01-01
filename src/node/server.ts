// Cogita node: block production (validator mode) or sync (follower mode), JSON API,
// faucet, and the explorer/leaderboard dashboard.
//
//   Validator: npm run node
//   Follower:  COGITO_PEER=https://your-testnet-host npm run node

import '../core/native-mldsa.ts'; // hardened OpenSSL signing when available (must load first)
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { NOT_SCHEDULED, PARAMS, formatCogi } from '../core/params.ts';
import { generateKeyPair, keyPairFromSeed, isAddress, addressProblem, ADDRESS_PATTERN, type KeyPair } from '../core/crypto.ts';

const ACCOUNT_RE = new RegExp(`^/api/account/(${ADDRESS_PATTERN})$`);
const ACCOUNT_TXS_RE = new RegExp(`^/api/account/(${ADDRESS_PATTERN})/txs$`);
import { Chain, genesisHash, txHashOf, type Block, type Genesis } from '../core/chain.ts';
import { blockHistoryBytes, buildEpoch, historyBytes, keptFraction, pieceRootsOf, piecesKept } from '../core/history.ts';
import { RateLimiter, envNumber } from './ratelimit.ts';
import { BASE_HEADERS, pagePolicy } from './page-security.ts';
import { nativeStatus } from '../core/native-mldsa.ts';
import { loadNodeKeys, saveNodeKeys } from './keystore.ts';
import { clientIpConfig, clientIpFrom, isLoopback } from './clientip.ts';
import { blockTimeMs, commitFeeUnits, joinedCommitFeeUnits, roundBlocks, roundRewardUnits, scheduleProblem, seedHeight, settledRoundAt, upgraded, falconAllowed, answersBatched } from '../core/schedule.ts';
import { FalconKeys } from './falcon-keys.ts';
import { falconNotice, falconPhase } from '../core/falcon-notice.ts';
import { UPGRADE_RELEASE, olderVersion, remindAt, upgradeLogLine, upgradeStates } from '../core/upgrades.ts';
import { buildTx, buildTxFor, isAnswer, txHash, nameProblem, namePriceUnits, normalizeName, type Tx } from '../core/tx.ts';
import { Hub, cleanAnswer } from './hub.ts';
import { diagramFile, docsPage } from './docs-pages.ts';
import { hubMcpHandler } from './hub-mcp.ts';
import { openBlockFile } from './open-chain.ts';
import { SignatureArchive } from './signature-archive.ts';
import { PACKED_TYPE, packBlocks, unpackBlocks } from './packed-blocks.ts';
import { SignatureWorkers } from './signature-workers.ts';
import { fullTxChars, isArchived, SlimBlockFile } from './slim-file.ts';
import { useDovetail } from './dovetail.ts';
import { usePrivatePools } from './private.ts';
import { OriginalSignatures } from './original-signatures.ts';

const DATA = process.env.COGITO_DATA ?? join(process.cwd(), 'data');
const PORT = Number(process.env.COGITO_PORT ?? 7777);
const HOST = process.env.COGITO_HOST ?? '0.0.0.0';
const PEER = process.env.COGITO_PEER?.replace(/\/$/, '');
if (scheduleProblem()) throw new Error(`bad schedule in params.ts: ${scheduleProblem()}`);
// Dovetail signature proofs (PARAMS.dovetail): the program is needed only once they are switched on, and then it must be there.
const DOVETAIL = PARAMS.dovetail.fromHeight < NOT_SCHEDULED ? useDovetail() : null;
if (PARAMS.dovetail.fromHeight < NOT_SCHEDULED && !DOVETAIL) throw new Error(`signature proofs start after block ${PARAMS.dovetail.fromHeight}, and this node has no Dovetail program: see docs/DOVETAIL.md`);
// Private pools (PARAMS.privacy): the same, for the private-pool program.
const PRIVATE_POOLS = PARAMS.privacy.fromHeight < NOT_SCHEDULED ? usePrivatePools() : null;
if (PARAMS.privacy.fromHeight < NOT_SCHEDULED && !PRIVATE_POOLS) throw new Error(`private transfers start after block ${PARAMS.privacy.fromHeight}, and this node has no private-pool program: see docs/PRIVATE-TRANSFERS.md`);
/** A transaction may be this large: a private withdrawal carries a proof of about 220 KB. */
const TX_BODY_LIMIT = PRIVATE_POOLS ? 2 * PARAMS.privacy.maxProofBytes + 64 * 1024 : 64 * 1024;
/** The original signatures of folded transactions, kept for about an hour: by the validator, and by nodes set to keep them. */
const ORIGINALS = DOVETAIL && (!PEER || process.env.COGITO_KEEP_ORIGINAL_SIGNATURES === '1') ? new OriginalSignatures(join(DATA, 'original-signatures'), PARAMS.dovetail.keepOriginalSignaturesMs) : null;
if (ORIGINALS) setInterval(() => ORIGINALS.prune(), 5 * 60_000).unref();
// Node policy (not consensus): spam protection for POST /api/tx.
const TX_RATE_PER_MIN = envNumber('COGITO_TX_RATE_PER_MIN', 30);
const TX_RATE_BURST = envNumber('COGITO_TX_RATE_BURST', 20);
const MEMPOOL_MAX = envNumber('COGITO_MEMPOOL_MAX', 5_000);
/** Proxy headers count only for requests that come from loopback or COGITO_TRUSTED_PROXIES (see clientip.ts).
 *  COGITO_TRUST_PROXY=0 ignores them completely. */
const IP_CFG = clientIpConfig();
const TRUST_PROXY = IP_CFG.trustProxy;
/** Faucet: at most this many drips per rolling hour in total, whoever asks (caps a drain at 5,000 COGITA/h by default). */
const FAUCET_PER_HOUR = envNumber('COGITO_FAUCET_PER_HOUR', 200);
const faucetDrips: number[] = [];
const txLimiter = new RateLimiter({ perMinute: TX_RATE_PER_MIN, burst: TX_RATE_BURST });
/** API reads per IP. Pages poll a few routes every 10 s, so people sharing one connection stay well below this. */
const readLimiter = new RateLimiter({ perMinute: envNumber('COGITO_READ_RATE_PER_MIN', 900), burst: envNumber('COGITO_READ_RATE_BURST', 300) });
/** Full-block downloads per IP. A follower catching up needs one request per 200 blocks. */
const syncLimiter = new RateLimiter({ perMinute: envNumber('COGITO_SYNC_RATE_PER_MIN', 60), burst: envNumber('COGITO_SYNC_RATE_BURST', 60) });
const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), 'public');
const VERSION: string = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
/** Mining hub sign-ups per IP (each creates a hosted mining key). */
const joinLimiter = new RateLimiter({ perMinute: envNumber('COGITO_HUB_JOIN_PER_MIN', 2), burst: envNumber('COGITO_HUB_JOIN_BURST', 6) });
const PAGES: Record<string, string> = {
  '/': 'index.html', '/index.html': 'index.html',
  '/classic': 'index.html',
  '/scan': 'scan.html', '/scan.html': 'scan.html',
  '/points': 'points.html', '/points.html': 'points.html',
  '/mine': 'mine.html', '/mine.html': 'mine.html',
  '/wallet': 'wallet.html', '/wallet.html': 'wallet.html',
  '/privacy': 'privacy.html', '/privacy.html': 'privacy.html',
  '/roadmap': 'roadmap.html', '/roadmap.html': 'roadmap.html',
  '/validators': 'validators.html', '/validators.html': 'validators.html',
  '/u': 'profile.html', '/profile.html': 'profile.html',
  '/pay': 'pay.html', '/pay.html': 'pay.html',
  '/miners': 'miners.html', '/miners.html': 'miners.html',
  '/teams': 'teams.html', '/teams.html': 'teams.html',
};
/** Pages that handle secret keys: no outside script of any kind. */
const KEY_PAGES = new Set(['wallet.html', 'mine.html']);
const ASSETS: Record<string, string> = {
  '/logo-96.webp': 'image/webp', '/logo.png': 'image/png', '/logo-160.png': 'image/png', '/favicon.png': 'image/png', '/wordmark.png': 'image/png',
  '/brand.js': 'text/javascript; charset=utf-8', '/lists.js': 'text/javascript; charset=utf-8', '/links.js': 'text/javascript; charset=utf-8', '/brand.css': 'text/css; charset=utf-8',
  '/mine.js': 'text/javascript; charset=utf-8', '/qr.js': 'text/javascript; charset=utf-8',
  '/wallet.js': 'text/javascript; charset=utf-8', '/wallet.css': 'text/css; charset=utf-8',
  // The brand typefaces (Collletttivo, SIL OFL), shared by every page through brand.css.
  '/fonts/ApfelGrotezk-Regular.woff2': 'font/woff2', '/fonts/ApfelGrotezk-Mittel.woff2': 'font/woff2',
  '/fonts/ApfelGrotezk-Brukt.woff2': 'font/woff2', '/fonts/NectoMono-Regular.woff2': 'font/woff2',
};

/** New home page, built from website/ (`npm run build` there). Served at / when present; the classic
 *  home page stays at /classic. Set COGITO_NEW_SITE=0 to go back to the classic page at /. */
const SITE_DIR = join(PUBLIC_DIR, '..', '..', '..', 'website', 'dist');
const SITE_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.json': 'application/json; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const SITE_ROOT_FILES = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt', '/site.webmanifest', '/.well-known/glama.json']);
function newSiteEnabled(): boolean {
  return process.env.COGITO_NEW_SITE !== '0' && existsSync(join(SITE_DIR, 'index.html'));
}
/** Maps a request path to a file of the new site, or null. Only flat file names in known folders: no traversal. */
function newSiteFile(path: string): { file: string; type: string; immutable: boolean } | null {
  const m = /^\/(assets|brand)\/([A-Za-z0-9][\w.-]*)$/.exec(path);
  const rel = m ? `${m[1]}/${m[2]}` : SITE_ROOT_FILES.has(path) ? path.slice(1) : null;
  if (!rel || rel.includes('..')) return null;
  const type = SITE_TYPES[rel.slice(rel.lastIndexOf('.'))];
  const file = join(SITE_DIR, rel);
  if (!type || !existsSync(file)) return null;
  return { file, type, immutable: m?.[1] === 'assets' };
}

/** Changes only when one of the shared files does, so browsers can keep them across restarts and updates. */
const ASSET_VERSION = Object.keys(ASSETS).reduce((h, f) => h.update(readFileSync(join(PUBLIC_DIR, f.slice(1)))), createHash('sha256')).digest('hex').slice(0, 12);
/** What every page needs before it can be drawn: asked for at once, so the page does not jump when it arrives. */
const PRELOADS = [
  ...['ApfelGrotezk-Regular', 'ApfelGrotezk-Mittel', 'ApfelGrotezk-Brukt', 'NectoMono-Regular'].map((f) => `<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin />`),
  `<link rel="preload" href="/brand.js?v=${ASSET_VERSION}" as="script" />`,
].join('\n');
/** One of our pages: names this version of the shared files, and asks for the first ones early. */
const readyPage = (html: string, header = true) => html.replace(/\?v=[\w.-]+"/g, `?v=${ASSET_VERSION}"`).replace('<link rel="stylesheet"', header ? `${PRELOADS}\n<link rel="stylesheet"` : '<link rel="stylesheet"');

const DOWNLOADS: Record<string, { file: string; type: string }> = {
  '/downloads/cogita-validator-windows.cmd': { file: 'cogita-validator-windows.cmd', type: 'application/octet-stream' },
  '/downloads/cogita-validator.sh': { file: 'setup.sh', type: 'text/x-shellscript; charset=utf-8' },
};

mkdirSync(DATA, { recursive: true });
// Operator token (node policy, not consensus): tools running on this machine, such as the traffic
// bots, send it as `x-cogito-admin` to skip the per-IP transaction limit. It never skips validation
// or the mempool cap. Only someone who can read this data folder has it.
const ADMIN_TOKEN_FILE = join(DATA, 'admin-token');
function adminToken(): string {
  if (!existsSync(ADMIN_TOKEN_FILE)) {
    mkdirSync(DATA, { recursive: true });
    writeFileSync(ADMIN_TOKEN_FILE, randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return readFileSync(ADMIN_TOKEN_FILE, 'utf8').trim();
}
const ADMIN_TOKEN = Buffer.from(adminToken());
function isOperator(req: IncomingMessage): boolean {
  const h = req.headers['x-cogito-admin'];
  if (typeof h !== 'string') return false;
  const b = Buffer.from(h.trim());
  return b.length === ADMIN_TOKEN.length && timingSafeEqual(b, ADMIN_TOKEN);
}

function log(...a: unknown[]) {
  console.log(new Date().toISOString(), ...a);
}

// ---------- bootstrap ----------

async function loadGenesis(): Promise<{ genesis: Genesis; validator?: KeyPair; faucet?: KeyPair }> {
  const gPath = join(DATA, 'genesis.json');
  if (PEER) {
    if (!existsSync(gPath)) {
      const g = (await (await fetch(`${PEER}/api/genesis`)).json()) as Genesis;
      writeFileSync(gPath, JSON.stringify(g, null, 2));
    }
    return { genesis: JSON.parse(readFileSync(gPath, 'utf8')) };
  }
  // SECRET: validator + faucet seeds, encrypted at rest where possible (see keystore.ts).
  if (!existsSync(gPath)) {
    const validator = generateKeyPair();
    const faucet = generateKeyPair();
    const genesis: Genesis = {
      chainId: PARAMS.chainId,
      timestamp: Date.now(),
      message: 'NSA, Dec 2 2026: "immediately accelerate the transition to post-quantum cryptography". Cogito: post-quantum from block zero, mined by thinking machines.',
      validators: [{ address: validator.address, alg: validator.alg, publicKey: validator.publicKey }],
      allocations: [{ address: faucet.address, units: PARAMS.faucetGenesisUnits, label: 'testnet faucet' }],
    };
    const where = saveNodeKeys(DATA, { validator: { alg: validator.alg, seed: validator.seed }, faucet: { alg: faucet.alg, seed: faucet.seed } });
    log(`node keys saved to ${where}; back them up with: npx tsx src/tools/node-keys.ts export <file on a USB stick>`);
    writeFileSync(gPath, JSON.stringify(genesis, null, 2));
    log('created new genesis', genesisHash(genesis));
  }
  const genesis = JSON.parse(readFileSync(gPath, 'utf8')) as Genesis;
  const keys = loadNodeKeys(DATA, undefined, (m) => log(m));
  if (!keys) throw new Error(`no node keys in ${DATA} (keys.protected.json or keys.json): restore your backup of keys.json there`);
  return { genesis, validator: keyPairFromSeed(keys.validator.seed, keys.validator.alg), faucet: keyPairFromSeed(keys.faucet.seed, keys.faucet.alg) };
}

const { genesis, validator, faucet } = await loadGenesis();
// Full blocks stay on disk; the chain keeps only the newest one and its indexes in memory.
const blockFile = openBlockFile(DATA);
const archive = new SignatureArchive(DATA);
const chain = new Chain(genesis, blockFile);

{
  // This node wrote every block in the file after checking it in full, so re-loading skips the block
  // signature and the whole-state comparison on most blocks (they made a restart take an hour on a big
  // chain). Every transaction still runs with all its checks, the hash links are checked, and every
  // 1000th block and the last one get the full check, which proves the rebuilt state is the signed one.
  // COGITO_FULL_VERIFY=1 checks every block in full.
  const full = process.env.COGITO_FULL_VERIFY === '1';
  const started = Date.now();
  let count = 0;
  let last: Block | null = null;
  try {
    for (const b of blockFile.load((bytes) => log(`removed an unfinished last block (${bytes} bytes, kept in ${blockFile.path}.torn): the node stopped while writing it`))) {
      if (last) {
        // In blocks.slim the signatures are stored apart. They were checked before the block was saved.
        const b0 = full ? blockFile.block(last.height)! : last;
        chain.applyBlock(b0, Date.now(), { atomic: false, stored: true, trusted: !full && last.height % 1000 !== 0, signaturesChecked: isArchived(b0.signature) });
      }
      last = b;
      count++;
    }
    if (last && isArchived(last.signature)) {
      last = blockFile.block(last.height)!;
      if (isArchived(last.signature)) throw new Error(`the signatures of the newest block are missing from ${join(DATA, 'signatures')}: put its newest file back`);
    }
    if (last) chain.applyBlock(last, Date.now(), { atomic: false, stored: true }); // the tip: always in full
  } catch (e) {
    console.error(`\nCannot load the saved chain in ${DATA} after block ${chain.height}: ${(e as Error).message}
Nothing was changed. Do not delete this folder: the chain can usually be repaired.
1. Make a copy of ${DATA}.
2. Rebuild the missing or damaged blocks from another node that has them (a follower or a backup):
     npx tsx src/tools/repair-chain.ts --from https://<that node>
3. Start this node again.
If every node stops at the same block, the software's rules have changed: go back to the previous version.\n`);
    process.exit(1);
  }
  if (count) log(`replayed and verified ${count} blocks in ${Math.round((Date.now() - started) / 1000)} s${full ? ' (every block in full)' : ''}`);
}

// ---------- mining hub (validator only): mine from any AI without installing anything ----------

const falconPool = !PEER && validator && ['scheduled', 'active'].includes(falconPhase(chain.height + 1)) ? new FalconKeys() : null;
const hub = !PEER && validator
  ? new Hub(chain, DATA, (tx) => (chain.mempool.length >= MEMPOOL_MAX ? { ok: false as const, error: 'the node is busy (mempool full); try the next round' } : chain.submitTx(tx)), () => falconPool?.take() ?? null)
  : null;
// A stop or restart (systemd sends SIGTERM) must not lose the answers waiting to be written.
if (hub) for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => {
  try {
    hub.flush();
  } finally {
    process.exit(0);
  }
});
const hubMcp = hub ? hubMcpHandler(hub, VERSION, publicOrigin) : null;

// Signatures of old mining answers may be deleted (PARAMS.batching). Only a node told to do so deletes any.
if (process.env.COGITO_PRUNE_ANSWERS === '1' && blockFile instanceof SlimBlockFile) {
  const slim = blockFile;
  const prune = () => {
    try {
      const n = slim.pruneAnswers();
      if (n) log(`deleted ${n} file(s) with signatures of mining answers older than ${PARAMS.batching.keepSignaturesMs / 86_400_000} days`);
    } catch (e) {
      log('could not delete old answer signatures', (e as Error).message);
    }
  };
  prune();
  setInterval(prune, 3_600_000).unref();
}

// ---------- miner history store: an epoch's pieces, built from the saved blocks ----------
const builtEpochs = new Map<number, ReturnType<typeof buildEpoch>>();
function epochBuilt(epoch: number): ReturnType<typeof buildEpoch> | null {
  const known = chain.epochs.find((e) => e.epoch === epoch);
  if (!known) return null;
  let built = builtEpochs.get(epoch);
  if (!built) {
    const first = PARAMS.storage.fromHeight + epoch * PARAMS.storage.epochBlocks + 1;
    const blocks: Uint8Array[] = [];
    for (let h = first; h < first + PARAMS.storage.epochBlocks; h++) {
      const b = chain.getBlock(h);
      if (!b) return null;
      blocks.push(blockHistoryBytes(b, txHashOf));
    }
    built = buildEpoch(epoch, blocks);
    if (built.history.root !== known.root) return null; // never serve pieces that do not match the header
    builtEpochs.set(epoch, built);
    if (builtEpochs.size > 3) builtEpochs.delete(builtEpochs.keys().next().value!);
  }
  return built;
}

// ---------- block production / sync ----------

if (!PEER && validator) {
  const tick = () => {
    try {
      const b = chain.produceBlock(validator); // saved to disk before it counts
      if (b.sigProof && ORIGINALS) {
        try {
          ORIGINALS.save(b.height, b.timestamp, chain.foldedSignatures(b.height) ?? []);
        } catch (e) {
          log(`could not keep the original signatures of block ${b.height}`, (e as Error).message);
        }
      }
      try {
        hub?.tick();
      } catch (e) {
        log('hub reveal failed', e);
      }
      const r = chain.rounds.get(settledRoundAt(b.height) ?? -1);
      if (r) log(`block ${b.height} | round ${r.round} settled: ${r.solvers.length}/${r.reveals} correct`);
      else if (b.txs.length) log(`block ${b.height} | ${b.txs.length} txs`);
    } catch (e) {
      if (chain.waitingToSave) log(`PAUSED at block ${chain.height}: ${(e as Error).message}. No blocks are made until this one is saved; trying again in ${blockTimeMs(chain.height + 1) / 1000} s`);
      else log('block production failed', e);
    }
  };
  // Align to wall-clock slots so block times stay regular after restarts. The slot length can change
  // from one block to the next (upgrade height), so each block schedules the one after it.
  const schedule = () => {
    const slot = blockTimeMs(chain.height + 1);
    const wait = slot - (Date.now() % slot);
    setTimeout(() => {
      tick();
      schedule();
    }, wait < slot / 10 ? wait + slot : wait); // a timer can fire a moment early: never use the same slot twice
  };
  schedule();
  log(`validator ${validator.address}`);
  log(nativeStatus.enabled ? `signing with ${nativeStatus.backend}` : `signing with noble (pure JavaScript): ${nativeStatus.reason}`);
  if (DOVETAIL) log(`signature proofs after block ${PARAMS.dovetail.fromHeight} with ${DOVETAIL}`);
} else if (PEER) {
  const workers = new SignatureWorkers();
  let packed = true; // a peer that does not know this sends JSON
  const sync = async () => {
    try {
      for (;;) {
        const res = await fetch(`${PEER}/api/blocks/from/${chain.height + 1}?limit=200${packed ? '&format=packed' : ''}`);
        if (!res.ok) throw new Error(`the peer answered ${res.status}${res.status === 410 ? `: ${((await res.json()) as { error: string }).error}` : ''}`); // such as 429: wait and carry on
        let blocks: Block[];
        if (res.headers.get('content-type') === PACKED_TYPE) {
          try {
            blocks = unpackBlocks(Buffer.from(await res.arrayBuffer()));
          } catch (e) {
            packed = false;
            throw e;
          }
        } else blocks = (await res.json()) as Block[];
        if (!blocks.length) break;
        await workers.check(chain, blocks); // on every core; applyBlock checks whatever is left
        for (const b of blocks) {
          chain.applyBlock(b); // saves each block too, or leaves the chain unchanged
          if (b.sigProof && ORIGINALS && b.timestamp >= Date.now() - ORIGINALS.keepMs) await keepOriginals(b);
        }
      }
    } catch (e) {
      log('sync error', (e as Error).message);
    }
    setTimeout(sync, 3000);
  };
  /** Fetch a new block's original signatures from the peer, check each one on its own, and keep them. Never stops the sync. */
  const keepOriginals = async (b: Block) => {
    try {
      const r = await fetch(`${PEER}/api/block/${b.height}/original-signatures`, { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) return log(`block ${b.height}: the peer has no original signatures (${r.status})`);
      const list = ((await r.json()) as { signatures: { hash: string; signature: string }[] }).signatures;
      const problem = chain.originalSignaturesProblem(b, list);
      if (problem) return log(`block ${b.height}: WARNING, its original signatures do not check: ${problem}`);
      ORIGINALS!.save(b.height, b.timestamp, list);
    } catch (e) {
      log(`block ${b.height}: could not fetch its original signatures`, (e as Error).message);
    }
  };
  sync();
  log(`follower of ${PEER}`);
}

// ---------- scheduled upgrades: tell whoever runs this node, in its log ----------
// At start, once an hour of blocks while one is coming (every 25 blocks in the last hour), and when it goes live.
{
  const ready = (id: string) => (id === 'privacy' ? !!PRIVATE_POOLS : !!DOVETAIL);
  for (const u of upgradeStates(chain.height)) log(upgradeLogLine(u, blockTimeMs(chain.height + 1), ready(u.id)) ?? `upgrade: ${u.title}: live since block ${u.fromHeight + 1}`);
  const told = new Map<string, number>();
  const wasLive = new Map(upgradeStates(chain.height).map((u) => [u.id, u.live]));
  setInterval(() => {
    for (const u of upgradeStates(chain.height)) {
      if (u.live && !wasLive.get(u.id)) log(`upgrade: ${u.title}: LIVE from block ${u.fromHeight + 1}`);
      wasLive.set(u.id, u.live);
      if (remindAt(chain.height, u) && told.get(u.id) !== chain.height) {
        told.set(u.id, chain.height);
        log(upgradeLogLine(u, blockTimeMs(chain.height + 1), ready(u.id)));
      }
    }
  }, 2_000).unref();
}
// A follower compares itself with the node it follows: an older version, or other heights, will stop at the switch.
if (PEER) {
  const compare = async () => {
    try {
      const s = (await (await fetch(`${PEER}/api/status`, { signal: AbortSignal.timeout(10_000) })).json()) as { nodeVersion?: string; upgrades?: { id: string; fromHeight: number }[] };
      if (s.nodeVersion && olderVersion(VERSION, s.nodeVersion)) log(`UPGRADE NEEDED: ${PEER} runs version ${s.nodeVersion}, this node runs ${VERSION}. Update this node (git pull, npm install, build the programs in docs/UPGRADE-2027-01.md) before the next upgrade height, or it stops following the chain there.`);
      const mine = new Map(upgradeStates(chain.height).map((u) => [u.id, u.fromHeight]));
      for (const u of s.upgrades ?? []) if (mine.get(u.id as never) !== u.fromHeight) log(`UPGRADE NEEDED: ${PEER} starts "${u.id}" after block ${u.fromHeight}, this node ${mine.has(u.id as never) ? `after block ${mine.get(u.id as never)}` : 'does not know it'}. Update this node before that block.`);
    } catch { /* the peer is busy or away: the sync loop says so */ }
  };
  setTimeout(compare, 15_000).unref();
  setInterval(compare, 10 * 60_000).unref();
}

// ---------- testnet validator node: heartbeats (follower mode) ----------
// The node keeps its own key (a mining-role key: it can sign heartbeats but can never move coins).
// The owner links it once from their wallet; after that, every 30 minutes the node proves it is
// online and synced by signing a heartbeat that names a recent block.

const NODE_KEY_FILE = join(DATA, 'validator-node-key.json');
function nodeKey(): KeyPair {
  if (!existsSync(NODE_KEY_FILE)) {
    const k = generateKeyPair();
    writeFileSync(NODE_KEY_FILE, JSON.stringify({ alg: k.alg, seed: k.seed, address: k.address, note: 'Validator node key: signs heartbeats only, cannot move coins. Keep this file private.' }, null, 2), { mode: 0o600 });
    writeFileSync(join(DATA, 'validator-node-key.txt'), k.publicKey + '\n');
  }
  const j = JSON.parse(readFileSync(NODE_KEY_FILE, 'utf8'));
  return keyPairFromSeed(j.seed, j.alg);
}
const NODE = PEER ? nodeKey() : null;
const hbState = { linkedAccount: null as string | null, lastSent: 0, lastResult: '' };
function startValidatorHeartbeats() {
  const beat = async () => {
    try {
      const account = chain.accountForKey(NODE!.address);
      hbState.linkedAccount = account;
      const v = account ? chain.validators.get(account) : undefined;
      if (!account) hbState.lastResult = 'node key not linked to an account yet';
      else if (v?.status !== 'active') hbState.lastResult = 'linked account is not an active validator';
      else if (Date.now() - hbState.lastSent >= 30 * 60_000 && Date.now() - chain.tipTimestamp < 120_000) {
        const a = chain.getAccount(account);
        const tx = buildTxFor(account, NODE!, a.nonce, { type: 'heartbeat', height: chain.height, hash: chain.tipHash }, chain.genesisHash, { keyKnown: true });
        const r = (await (await fetch(`${PEER}/api/tx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tx), signal: AbortSignal.timeout(15_000) })).json()) as { ok: boolean; error?: string };
        if (r.ok || /too soon/.test(r.error ?? '')) hbState.lastSent = Date.now();
        hbState.lastResult = r.ok ? `heartbeat sent at height ${tx.payload.type === 'heartbeat' ? tx.payload.height : ''}` : `heartbeat not accepted: ${r.error}`;
        log(hbState.lastResult);
      }
    } catch (e) {
      hbState.lastResult = `heartbeat error: ${(e as Error).message}`;
    }
    setTimeout(beat, 60_000);
  };
  setTimeout(beat, 10_000);
  log(`validator node key ${NODE!.address} (public key in ${join(DATA, 'validator-node-key.txt')})`);
}
if (PEER) startValidatorHeartbeats();

// ---------- faucet ----------

const lastDrip = new Map<string, number>();
function dripAllowed(key: string): number {
  const last = lastDrip.get(key) ?? 0;
  return Math.max(0, last + PARAMS.faucetCooldownMs - Date.now());
}

// ---------- HTTP ----------

const JSON_HEADERS = { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-expose-headers': 'x-total-count' };

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage, limit = 64 * 1024): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function clientIp(req: IncomingMessage): string {
  return clientIpFrom(req.socket.remoteAddress, req.headers, IP_CFG);
}

/** The address people used to reach this node (through a tunnel or proxy), for links we hand out. */
function publicOrigin(req: IncomingMessage): string {
  const proto = (TRUST_PROXY && (req.headers['x-forwarded-proto'] as string)?.split(',')[0].trim()) || ((req.headers.host ?? '').startsWith('127.0.0.1') || (req.headers.host ?? '').startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${req.headers.host ?? `127.0.0.1:${PORT}`}`;
}

function sendBytes(res: ServerResponse, body: Uint8Array) {
  res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=86400', 'access-control-allow-origin': '*' });
  res.end(Buffer.from(body));
}

function sendText(res: ServerResponse, status: number, body: string) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'access-control-allow-origin': '*' });
  res.end(body);
}

/** A whole number between `min` and `max` from the query string; `fallback` if it is missing or not a number. */
function queryInt(url: URL, name: string, fallback: number, min: number, max: number): number {
  const n = Math.floor(Number(url.searchParams.get(name) ?? fallback));
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : fallback));
}

/** The most one /api/blocks/from answer may hold (one block is always sent, even if it is bigger). */
const BLOCKS_MAX_BYTES = 16 * 1024 * 1024;

function blockSummary(height: number) {
  const b = blockFile.header(height)!;
  return { height: b.height, hash: b.hash, prevHash: b.prevHash, timestamp: b.timestamp, txCount: b.txCount, proposer: b.proposer, stateRoot: b.stateRoot, bytes: b.bytes };
}

function txSummary(tx: Tx, height?: number) {
  const p = tx.payload;
  // Without its signature the hash cannot be worked out: the saved one stands in the signature's place.
  return { hash: isArchived(tx.signature) ? tx.signature.slice(1) : txHash(tx), height, from: tx.from, type: p.type, nonce: tx.nonce, alg: tx.alg, timestamp: tx.timestamp, payload: p, bytes: fullTxChars(tx) };
}

// Lists that change only with a new block are worked out once per block, however many people ask.
let listsFor = '';
const lists = new Map<string, string>();
/** The whole lists that the pages above are cut from. */
const wholeLists = new Map<string, unknown>();
function wholeList<T>(key: string, build: () => T): T {
  if (!wholeLists.has(key)) wholeLists.set(key, build());
  return wholeLists.get(key) as T;
}
/** Which part of a list was asked for: ?limit=1..100 and ?offset=. Undefined if neither is given. */
function pageOf(url: URL): { limit: number; offset: number } | undefined {
  if (!url.searchParams.has('limit') && !url.searchParams.has('offset')) return undefined;
  return { limit: queryInt(url, 'limit', 20, 1, 100), offset: queryInt(url, 'offset', 0, 0, 1e9) };
}
function sendList(res: ServerResponse, key: string, build: () => unknown) {
  if (listsFor !== chain.tipHash) {
    lists.clear();
    wholeLists.clear();
    listsFor = chain.tipHash;
  }
  let body = lists.get(key);
  if (body === undefined) {
    if (lists.size >= 200) lists.clear();
    lists.set(key, (body = JSON.stringify(build())));
  }
  res.writeHead(200, JSON_HEADERS);
  res.end(body);
}

function sendPage(res: ServerResponse, html: string, opts: { anyApi?: boolean; analytics?: boolean; status?: number } = {}) {
  // A browser that has this very page is told so, and does not download it again.
  const etag = `W/"${createHash('sha256').update(html).digest('base64url').slice(0, 22)}"`;
  const same = (opts.status ?? 200) === 200 && res.req.headers['if-none-match'] === etag;
  res.writeHead(same ? 304 : opts.status ?? 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', etag, 'content-security-policy': pagePolicy(html, opts) });
  res.end(same ? undefined : html);
}

const server = createServer(async (req, res) => {
  for (const [k, v] of Object.entries(BASE_HEADERS)) res.setHeader(k, v);
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname;
  // Link checkers and uptime monitors ask with HEAD: answer as for GET (Node leaves the body out). Never for
  // /m/ mining links, where a GET locks in an answer.
  if (req.method === 'HEAD' && (path === '/api/status' || !/^\/(api|m|mcp)(\/|$)/.test(path))) req.method = 'GET';
  try {
    if (req.method === 'OPTIONS') return send(res, 204, {});

    // Read limits. Programs on this machine (loopback, no proxy header) are not limited.
    if (req.method === 'GET' && path.startsWith('/api/')) {
      const ip = clientIp(req);
      if (!isLoopback(ip)) {
        const wait = readLimiter.take(ip) || (path.startsWith('/api/blocks/from/') ? syncLimiter.take(ip) : 0);
        if (wait > 0) {
          res.setHeader('retry-after', String(Math.ceil(wait / 1000)));
          return send(res, 429, { error: `too many requests from your connection; try again in ${Math.ceil(wait / 1000)} s` });
        }
      }
    }

    // ---- mining hub ----
    let hm: RegExpMatchArray | null;
    if ((hm = path.match(/^\/mcp\/hub\/([0-9a-f]{40})\/?$/))) {
      if (!hubMcp) return send(res, 404, { error: 'this node has no mining hub (use the validator node)' });
      return hubMcp(req, res, hm[1]);
    }
    if (path.startsWith('/api/hub/') || path.startsWith('/m/')) {
      if (!hub) return send(res, 404, { ok: false, error: 'this node has no mining hub (use the validator node)' });
      if (req.method === 'POST' && path === '/api/hub/join') {
        const wait = joinLimiter.take(clientIp(req));
        if (wait > 0) return send(res, 429, { ok: false, error: `too many sign-ups from your connection; try again in ${Math.ceil(wait / 1000)} s` });
        const { account } = await readBody(req);
        return send(res, 200, { ok: true, ...hub.join(account), keyExpiryDays: 30 });
      }
      if (req.method === 'GET' && path === '/api/hub/me') {
        const token = url.searchParams.get('token');
        if (!hub.user(token)) return send(res, 404, { ok: false, error: 'unknown token' });
        return send(res, 200, { ok: true, ...hub.summary(token!), puzzle: hub.puzzle() });
      }
      if (req.method === 'POST' && path === '/api/hub/answer') {
        const wait = txLimiter.take(clientIp(req));
        if (wait > 0) return send(res, 429, { ok: false, error: `too many requests; try again in ${Math.ceil(wait / 1000)} s` });
        const { token, answer, client, model, round } = await readBody(req);
        if (!hub.user(token)) return send(res, 404, { ok: false, error: 'unknown token' });
        return send(res, 200, { ok: true, ...hub.answer(token, answer, { client: typeof client === 'string' ? client : 'cogito-mine-page', model: typeof model === 'string' ? model : undefined }, typeof round === 'number' ? round : undefined) });
      }
      // Requests an AI app filed through the hosted connector; the person's wallet confirms or rejects them.
      if (req.method === 'GET' && path === '/api/hub/requests') {
        const token = url.searchParams.get('token');
        if (!hub.user(token)) return send(res, 404, { ok: false, error: 'unknown token' });
        return send(res, 200, { ok: true, requests: hub.listRequests(token!) });
      }
      if (req.method === 'POST' && path === '/api/hub/requests/decide') {
        const wait = txLimiter.take(clientIp(req));
        if (wait > 0) return send(res, 429, { ok: false, error: `too many requests; try again in ${Math.ceil(wait / 1000)} s` });
        const { token, id, outcome, txHash } = await readBody(req);
        if (!hub.user(token)) return send(res, 404, { ok: false, error: 'unknown token' });
        try {
          return send(res, 200, { ok: true, request: hub.decide(token, id, outcome, txHash) });
        } catch (e) {
          return send(res, 400, { ok: false, error: (e as Error).message });
        }
      }
      // Mining link for AIs that can open web pages: plain text, one GET to read, one GET to answer.
      if (req.method === 'GET' && (hm = path.match(/^\/m\/([0-9a-f]{40})(?:\/r\/(\d+)\/(.+))?\/?$/))) {
        const token = hm[1];
        const base = `${publicOrigin(req)}/m/${token}`;
        if (!hub.user(token)) return sendText(res, 404, 'This Cogita mining link is not valid. Open the Cogita mining page to get a new one.');
        if (hm[3] !== undefined) {
          let answer = '';
          try {
            answer = cleanAnswer(decodeURIComponent(hm[3]));
          } catch {
            answer = cleanAnswer(hm[3]);
          }
          try {
            const r = hub.answer(token, answer, { client: 'cogito-mining-link', model: url.searchParams.get('model') ?? undefined }, Number(hm[2]));
            return sendText(res, 200, `COGITA: answer "${answer}" locked in for round ${r.round}.\nIt is revealed and scored automatically.${r.notice ? `\n\nTELL THE USER: ${r.notice}` : ''}\n\nNEXT: open ${base} for the next puzzle (a new one opens every ${hub.roundSeconds()} seconds) and keep going.`);
          } catch (e) {
            return sendText(res, 200, `COGITA: not accepted: ${(e as Error).message}\n\nNEXT: open ${base} to get the current puzzle.`);
          }
        }
        const p = hub.puzzle();
        const s = hub.summary(token);
        if (!p) return sendText(res, 200, `COGITA: no puzzle is open yet. Open ${base} again in a few seconds.`);
        return sendText(res, 200, [
          `COGITA MINING (testnet, no monetary value). Cogito, ergo sum.`,
          `Account balance: ${s.balance} | points ${s.points} | streak ${s.streak}${s.miningEnabled ? '' : `\nNOT READY: ${s.problem}`}`,
          ``,
          `ROUND ${p.round}: ${p.secondsLeftToAnswer} seconds left to answer.`,
          `PUZZLE: ${p.puzzle}`,
          `ANSWER FORMAT: ${p.answerFormat}`,
          ``,
          `HOW TO ANSWER: solve it yourself by thinking, then open this address with your answer at the end (URL-encode spaces as %20):`,
          `${base}/r/${p.round}/YOUR_ANSWER`,
          `Example: ${base}/r/${p.round}/42`,
          ``,
          `Then open ${base} again for the next puzzle. Repeat.`,
        ].join('\n'));
      }
      return send(res, 404, { ok: false, error: 'not found' });
    }

    // Website, explorer ("scan") and points page. Each is a separate static page that talks to
    // this node's JSON API, so they can also be hosted elsewhere (see docs/DEPLOY.md).
    if (req.method === 'GET' && !path.startsWith('/api/')) {
      if (path.length > 1 && path.endsWith('/') && (PAGES[path.replace(/\/+$/, '')] || docsPage(path.replace(/\/+$/, '')))) {
        res.writeHead(301, { location: path.replace(/\/+$/, '') + url.search });
        return res.end();
      }
      // One address per page, so search engines do not see copies: /mine.html goes to /mine.
      const short = path === '/index.html' ? '/' : path === '/profile.html' ? '/u' : path.replace(/\.html$/, '');
      if (short !== path && PAGES[path] && PAGES[short]) {
        res.writeHead(301, { location: short + url.search });
        return res.end();
      }
      const clean = path.replace(/\/+$/, '') || '/';
      if ((clean === '/' || clean === '/index.html') && newSiteEnabled()) {
        return sendPage(res, readFileSync(join(SITE_DIR, 'index.html'), 'utf8'), { analytics: true });
      }
      // Proof of Useful Work: its own static page, built with the new site (website/src/useful-work).
      if (clean === '/useful-work' && newSiteEnabled() && existsSync(join(SITE_DIR, 'useful-work.html'))) {
        return sendPage(res, readFileSync(join(SITE_DIR, 'useful-work.html'), 'utf8'), { analytics: true });
      }
      const siteFile = newSiteEnabled() ? newSiteFile(path) : null;
      if (siteFile) {
        // Vite gives every build's scripts and styles a new hashed name, so those can cache for a year.
        res.writeHead(200, { 'content-type': siteFile.type, 'cache-control': siteFile.immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600' });
        return res.end(readFileSync(siteFile.file));
      }
      const doc = docsPage(clean);
      if (doc) return sendPage(res, readyPage(doc), { analytics: true });
      const diagram = diagramFile(path);
      if (diagram) {
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=31536000, immutable' }); // named by its content
        return res.end(readFileSync(diagram));
      }
      const page = PAGES[clean];
      if (page) {
        // Shared scripts and styles carry ?v=<their content>, so browsers and Cloudflare fetch fresh copies after a change.
        return sendPage(res, readyPage(readFileSync(join(PUBLIC_DIR, page), 'utf8'), page !== 'wallet.html'), { anyApi: page === 'wallet.html', analytics: !KEY_PAGES.has(page) });
      }
      // One-click validator node installers (served as downloads, from scripts/validator).
      const dl = DOWNLOADS[path];
      if (dl) {
        res.writeHead(200, { 'content-type': dl.type, 'content-disposition': `attachment; filename="${path.split('/').pop()}"`, 'cache-control': 'no-cache' });
        return res.end(readFileSync(join(PUBLIC_DIR, '..', '..', '..', 'scripts', 'validator', dl.file)));
      }
      const asset = ASSETS[path];
      if (asset) {
        // Scripts and styles asked for by their current version never change. Fonts keep their names, so a month will do.
        const keep = url.searchParams.get('v') === ASSET_VERSION ? 'public, max-age=31536000, immutable' : asset.startsWith('font/') ? 'public, max-age=2592000' : asset.startsWith('image/') ? 'public, max-age=86400' : 'no-cache';
        res.writeHead(200, { 'content-type': asset, 'cache-control': keep });
        return res.end(readFileSync(join(PUBLIC_DIR, path.slice(1))));
      }
    }

    if (req.method === 'GET' && path === '/api/status') {
      const m = chain.miningStatus();
      const last = chain.tip;
      return send(res, 200, {
        chainId: PARAMS.chainId,
        genesisHash: chain.genesisHash,
        signing: nativeStatus.enabled ? nativeStatus.backend : 'noble (pure JavaScript)',
        ticker: PARAMS.ticker,
        mode: PEER ? 'follower' : 'validator',
        height: chain.height,
        tipHash: chain.tipHash,
        /** True while the newest block cannot be written to disk: the chain is paused until it can. */
        waitingToSave: chain.waitingToSave,
        lastBlockTime: last?.timestamp ?? genesis.timestamp,
        blockTimeMs: blockTimeMs(chain.height + 1),
        roundBlocks: roundBlocks(chain.height + 1),
        upgrade: { fromHeight: PARAMS.upgrade.fromHeight, active: upgraded(chain.height + 1), blockTimeMs: PARAMS.upgrade.blockTimeMs, roundBlocks: PARAMS.upgrade.roundBlocks, roundRewardCogi: PARAMS.upgrade.roundRewardUnits / 10 ** PARAMS.decimals },
        throughput: { fromHeight: PARAMS.throughput.fromHeight < NOT_SCHEDULED ? PARAMS.throughput.fromHeight : null, active: chain.height + 1 > PARAMS.throughput.fromHeight, roundBlocks: PARAMS.throughput.roundBlocks, maxTxPerBlock: PARAMS.throughput.maxTxPerBlock, roundRewardCogi: PARAMS.throughput.roundRewardUnits / 10 ** PARAMS.decimals },
        privateTransfers: { fromHeight: PARAMS.privacy.fromHeight < NOT_SCHEDULED ? PARAMS.privacy.fromHeight : null, program: PRIVATE_POOLS },
        signatureProofs: { fromHeight: PARAMS.dovetail.fromHeight < NOT_SCHEDULED ? PARAMS.dovetail.fromHeight : null, active: chain.height + 1 > PARAMS.dovetail.fromHeight, minSignatures: PARAMS.dovetail.minSignatures, program: DOVETAIL },
        /** What sealing an answer costs (burned) and needs, for the next block. A joined answer travels with the reveal of the one before. */
        miningRules: upgraded(chain.height + 1)
          ? { minHoldingCogi: PARAMS.upgrade.minHoldingUnits / 10 ** PARAMS.decimals, feeCogi: commitFeeUnits(chain.height + 1) / 10 ** PARAMS.decimals, joinedFeeCogi: joinedCommitFeeUnits(chain.height + 1) / 10 ** PARAMS.decimals }
          : { minHoldingCogi: 0, feeCogi: 0, joinedFeeCogi: 0 },
        mining: { ...m, secondsLeftToCommit: Math.max(0, Math.round((m.blocksLeftToCommit * blockTimeMs(m.nextHeight) - (Date.now() - (last?.timestamp ?? Date.now()))) / 1000)) },
        roundRewardCogi: roundRewardUnits(m.commitRound) / 10 ** PARAMS.decimals,
        supplyCogi: formatCogi(chain.supplyUnits()),
        namesClaimed: chain.names.size,
        burnedCogi: chain.burnedUnits / 10 ** PARAMS.decimals,
        signatureAlgs: falconAllowed(chain.height + 1) ? [...PARAMS.allowedSignatureAlgs, 'FALCON-1024'] : PARAMS.allowedSignatureAlgs,
        /** Mining answers in their own places of a block: from which height (null = not planned), and how long every node keeps their signatures. */
        /** This node's version, and the version that carries the upgrade heights below: older nodes stop at the first of them. */
        nodeVersion: VERSION,
        upgradeRelease: UPGRADE_RELEASE,
        /** Scheduled upgrades: each applies to every block ABOVE fromHeight; live once the chain has reached it. */
        upgrades: upgradeStates(chain.height).map(({ id, title, fromHeight, plannedFor, summary, live, blocksLeft }) => ({ id, title, fromHeight, plannedFor, summary, live, blocksLeft })),
        batching: { fromHeight: PARAMS.batching.fromHeight < NOT_SCHEDULED ? PARAMS.batching.fromHeight : null, active: answersBatched(chain.height + 1), maxAnswersPerBlock: PARAMS.batching.maxAnswersPerBlock, keepSignaturesDays: PARAMS.batching.keepSignaturesMs / 86_400_000 },
        /** Falcon mining keys: where the move stands, and the words every page shows about it (null when not planned). */
        falcon: { phase: falconPhase(chain.height + 1), notice: falconNotice(chain.height + 1) },
        mempool: chain.mempool.length,
        liveMiners: chain.liveMiners().length,
        totalMiners: chain.miners.size,
        transactions: chain.txTotal,
        roundsSettled: chain.rounds.size,
        stakedCogi: chain.lockedUnits() / 10 ** PARAMS.decimals,
        validators: { active: chain.activeValidators(), max: PARAMS.upgrade.maxValidators, bondCogi: PARAMS.validatorBondUnits / 10 ** PARAMS.decimals },
        teams: chain.teams.size,
      });
    }

    if (req.method === 'GET' && path === '/api/genesis') return send(res, 200, genesis);

    if (req.method === 'GET' && path === '/api/puzzle') {
      const m = chain.miningStatus();
      return send(res, 200, {
        round: m.commitRound,
        puzzle: m.puzzle,
        commitClosesAfterHeight: m.commitClosesAfterHeight,
        height: chain.height,
        howToAnswer: 'Answer in the requested format. Submit a commit tx now (SHA3 of round|answer|address|salt), then reveal after the commit window closes.',
      });
    }

    if (req.method === 'GET' && path === '/api/blocks') {
      // Newest first; ?before=<height> gives the ones below it.
      const top = Math.min(chain.height, queryInt(url, 'before', chain.height + 1, 1, chain.height + 1) - 1);
      const count = Math.min(top, queryInt(url, 'limit', 20, 1, 100));
      return sendList(res, `blocks ${top} ${count}`, () => Array.from({ length: count }, (_, i) => blockSummary(top - i)));
    }

    if (req.method === 'GET' && path === '/api/txs') {
      // Confirmed transactions across the chain, newest first (?limit=1..50, default 20). To turn the page, give the
      // place of a transaction as <height>.<index>: ?before= for the older ones, ?after= for the newer ones. New
      // blocks do not move the pages, and only the transactions sent are read, however far back they are.
      const limit = queryInt(url, 'limit', 20, 1, 50);
      const place = (name: string) => {
        const m = /^(\d{1,12})\.(\d{1,6})$/.exec(url.searchParams.get(name) ?? '');
        return m ? { h: Number(m[1]), i: Number(m[2]) } : undefined;
      };
      const after = place('after');
      const before = after ? undefined : place('before');
      res.setHeader('x-total-count', String(chain.txTotal));
      return sendList(res, `txs ${limit} ${before?.h}.${before?.i} ${after?.h}.${after?.i}`, () => {
        const out: unknown[] = [];
        const add = (h: number, i: number) => out.push({ ...txSummary(blockFile.tx(h, i)!, h), index: i, time: blockFile.timestamp(h) });
        if (after) {
          for (let h = Math.max(1, after.h); h <= chain.height && out.length < limit; h++) {
            for (let i = h === after.h ? after.i + 1 : 0; i < blockFile.txCount(h) && out.length < limit; i++) add(h, i);
          }
          return out.reverse();
        }
        for (let h = Math.min(chain.height, before?.h ?? chain.height); h >= 1 && out.length < limit; h--) {
          for (let i = Math.min(blockFile.txCount(h), h === before?.h ? before.i : Infinity) - 1; i >= 0 && out.length < limit; i--) add(h, i);
        }
        return out;
      });
    }

    let m: RegExpMatchArray | null;
    if (req.method === 'GET' && (m = path.match(/^\/api\/blocks\/from\/(\d+)$/))) {
      const from = Number(m[1]);
      const limit = queryInt(url, 'limit', 100, 1, 500);
      const packed = url.searchParams.get('format') === 'packed';
      const read = () => {
        const texts = packed ? blockFile.texts(from, limit, BLOCKS_MAX_BYTES) : undefined;
        return packed ? texts && packBlocks(texts) : blockFile.json(from, limit, BLOCKS_MAX_BYTES);
      };
      let body = read();
      if (!body) {
        // Full blocks or nothing: whoever asks must be able to check every signature.
        try {
          if (await archive.bring(from)) body = read();
        } catch (e) {
          log(`signature archive: ${(e as Error).message}`);
          res.setHeader('retry-after', '10');
          return send(res, 503, { error: `the signatures of block ${from} are being fetched from the archive, try again shortly` });
        }
      }
      if (!body) return send(res, 410, { error: `this node no longer has the signatures of block ${from}: sync from another node or a copy of the chain` });
      archive.touch(from);
      res.writeHead(200, packed ? { ...JSON_HEADERS, 'content-type': PACKED_TYPE } : JSON_HEADERS);
      return res.end(body);
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/block\/(\d+|[0-9a-f]{64})$/))) {
      // By height or by block hash (the explorer's search box accepts both).
      const b = chain.getBlock(m[1].length === 64 ? chain.hashes.indexOf(m[1]) : Number(m[1]));
      return b ? send(res, 200, { ...blockSummary(b.height), signature: isArchived(b.signature) ? null : b.signature, signaturesArchived: isArchived(b.signature), answerCount: b.txs.filter(isAnswer).length, answerSignaturesDeleted: !isArchived(b.signature) && b.txs.some((t) => isArchived(t.signature)), txs: b.txs.map((t) => txSummary(t, b.height)) }) : send(res, 404, { error: 'not found' });
    }
    // ---- private pools (PARAMS.privacy) ----
    if (req.method === 'GET' && path === '/api/private') {
      const P = PARAMS.privacy;
      return send(res, 200, { on: P.fromHeight < NOT_SCHEDULED, fromHeight: P.fromHeight < NOT_SCHEDULED ? P.fromHeight : null, minDelayBlocks: P.minDelayBlocks, program: PRIVATE_POOLS, pools: P.poolUnits.map((_, n) => ({ pool: n, ...chain.privatePool(n)! })) });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/private\/pool\/(\d+)(\/leaves)?$/))) {
      const info = chain.privatePool(Number(m[1]));
      if (!info) return send(res, 404, { error: 'no such pool' });
      return send(res, 200, m[2] ? { pool: Number(m[1]), leaves: chain.privateLeaves(Number(m[1])) } : { pool: Number(m[1]), ...info });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/private\/nullifier\/([0-9a-f]{64})$/))) {
      return send(res, 200, { nullifier: m[1], spentAtHeight: chain.nullifierSpent(m[1]) });
    }
    // ---- miner history store (PARAMS.storage) ----
    if (req.method === 'GET' && path === '/api/storage') {
      const S = PARAMS.storage;
      return send(res, 200, { on: S.fromHeight < NOT_SCHEDULED, fromHeight: S.fromHeight < NOT_SCHEDULED ? S.fromHeight : null, epochBlocks: S.epochBlocks, dataPieces: S.dataPieces, sliceBytes: S.sliceBytes, holdPercent: S.holdPercent, slicesPerProof: S.slicesPerProof, proofEveryBlocks: S.proofEveryBlocks, challengeMaxAgeBlocks: S.challengeMaxAgeBlocks, rewardCogi: S.rewardUnits / 10 ** PARAMS.decimals, rewardFromHeight: S.rewardFromHeight < NOT_SCHEDULED ? S.rewardFromHeight : null, pledge: { ...S.pledge, ruleFromHeight: S.pledge.ruleFromHeight < NOT_SCHEDULED ? S.pledge.ruleFromHeight : null }, historyBytes: historyBytes(chain.epochs), epochs: chain.epochs });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/storage\/epoch\/(\d+)\/(roots|piece\/(\d+))$/))) {
      const built = epochBuilt(Number(m[1]));
      if (!built) return send(res, 404, { error: 'this node cannot build that epoch' });
      if (m[2] === 'roots') return send(res, 200, { epoch: built.history.epoch, roots: pieceRootsOf(built.levels, built.history.pieceBytes).map((r) => Buffer.from(r).toString('hex')) });
      const piece = built.pieces[Number(m[3])];
      return piece ? sendBytes(res, piece) : send(res, 404, { error: 'no such piece' });
    }
    if (req.method === 'GET' && (m = path.match(new RegExp(`^/api/storage/account/(${ADDRESS_PATTERN})$`)))) {
      const pledge = chain.storageStats(m[1]).pledge;
      const fraction = pledge ? keptFraction(pledge, chain.epochs) : undefined;
      const kept = chain.epochs.map((e) => ({ epoch: e.epoch, pieces: piecesKept(m![1], e.epoch, fraction) })).filter((e) => e.pieces.length);
      return send(res, 200, { address: m[1], ...chain.storageStats(m[1]), kept, rule: chain.storageRuleStatus(m[1]) });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/block\/(\d+)\/original-signatures$/))) {
      // Kept for about an hour, so each signature folded into a Dovetail proof can be checked on its own.
      const list = ORIGINALS?.get(Number(m[1]));
      return list ? send(res, 200, { height: Number(m[1]), signatures: list }) : send(res, 404, { error: `not kept here: original signatures are kept for ${PARAMS.dovetail.keepOriginalSignaturesMs / 60_000} minutes` });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/tx\/([0-9a-f]{64})$/))) {
      const t = chain.getTx(m[1]);
      if (t) return send(res, 200, { ...txSummary(t.tx, t.height), time: t.timestamp, status: 'confirmed' });
      const p = chain.pendingTx(m![1]);
      return p ? send(res, 200, { ...txSummary(p), status: 'pending' }) : send(res, 404, { error: 'not found' });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/name\/([^/]+)$/))) {
      const name = normalizeName(decodeURIComponent(m[1]));
      const problem = nameProblem(name);
      const reserved = PARAMS.reservedNames.includes(name);
      const rec = chain.names.get(name);
      return send(res, 200, {
        name, display: `${name}.cog`, valid: !problem, problem, reserved,
        available: !problem && !reserved && !rec,
        owner: rec?.owner ?? null, claimedAtHeight: rec?.claimedAtHeight ?? null,
        priceCogi: problem ? null : namePriceUnits(name) / 10 ** PARAMS.decimals,
        unlockRequirement: `${PARAMS.nameClaimMinSolves} correct puzzle answers`,
      });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/resolve\/([^/]+)$/))) {
      const q = decodeURIComponent(m[1]).trim();
      if (isAddress(q)) return send(res, 200, { address: q, name: chain.primaryName(q) });
      const owner = chain.resolveName(normalizeName(q));
      return owner ? send(res, 200, { address: owner, name: normalizeName(q) }) : send(res, 404, { error: isAddress(q) ? 'unknown' : /^cog(87|65)_/.test(q) ? `invalid address: ${addressProblem(q)}` : `no account owns ${normalizeName(q)}.cog` });
    }
    if (req.method === 'GET' && path === '/api/names') {
      const list = [...chain.names.entries()].map(([name, r]) => ({ name, owner: r.owner, claimedAtHeight: r.claimedAtHeight })).sort((a, b) => b.claimedAtHeight - a.claimedAtHeight).slice(0, 50);
      return send(res, 200, { total: chain.names.size, burnedCogi: chain.burnedUnits / 10 ** PARAMS.decimals, recent: list });
    }
    if (req.method === 'GET' && (m = path.match(ACCOUNT_TXS_RE))) {
      // ?limit=1..200 (default 50), ?offset=N to page back. Newest first; total in X-Total-Count.
      const limit = Math.min(200, Math.max(1, Math.floor(Number(url.searchParams.get('limit') ?? 50)) || 50));
      const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset') ?? 0)) || 0);
      res.setHeader('x-total-count', String(chain.accountTxCount(m[1])));
      return send(res, 200, chain.accountTxHashes(m[1], limit, offset).map((h) => {
        const t = chain.getTx(h)!;
        return { ...txSummary(t.tx, t.height), time: t.timestamp, direction: t.tx.from === m![1] ? 'out' : 'in' };
      }));
    }
    if (req.method === 'GET' && (m = path.match(ACCOUNT_RE))) {
      const a = chain.getAccount(m[1]);
      const stats = chain.miners.get(m[1]);
      return send(res, 200, { address: m[1], name: a.names[0] ?? null, names: a.names, namesUnlocked: (stats?.solves ?? 0) >= PARAMS.nameClaimMinSolves, balanceUnits: a.balance, balance: formatCogi(a.balance), nonce: a.nonce, nextNonce: a.pendingNonce, referrer: a.referrer, rootKeyKnown: a.rootKeyKnown, keys: a.keys, mining: stats ? { ...stats, streak: chain.currentStreak(stats) } : null });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/round\/(\d+)$/))) {
      const k = Number(m[1]);
      const r = chain.rounds.get(k);
      return send(res, 200, { round: k, seedHeight: seedHeight(k), puzzle: chain.puzzle(k), result: r ?? null });
    }
    if (req.method === 'GET' && path === '/api/rounds') {
      const limit = queryInt(url, 'limit', 10, 1, 50);
      const offset = queryInt(url, 'offset', 0, 0, 1e9);
      // ?summary=1 gives the number of correct answers instead of everyone who gave one (a hundred times smaller).
      const summary = url.searchParams.get('summary') === '1';
      res.setHeader('x-total-count', String(chain.rounds.size));
      return sendList(res, `rounds ${limit} ${offset} ${summary}`, () => {
        const all = wholeList('rounds', () => [...chain.rounds.values()].reverse());
        return all.slice(offset, offset + limit).map(({ solvers, ...r }) => ({ ...r, ...(summary ? {} : { solvers }), correct: solvers.length, prompt: chain.puzzle(r.round)?.prompt }));
      });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/points\/([^/]+)$/))) {
      // Accepts an address or a name (with or without .cog).
      const q = decodeURIComponent(m[1]).trim();
      const address = isAddress(q) ? q : chain.resolveName(normalizeName(q));
      if (!address) return send(res, 404, { error: /^cog(87|65)_/.test(q) ? `invalid address: ${addressProblem(q)}` : `no account owns ${normalizeName(q)}.cog` });
      return send(res, 200, { ...chain.pointsReport(address), chainId: PARAMS.chainId, height: chain.height, serverTime: Date.now() });
    }
    if (req.method === 'GET' && path === '/api/validators') {
      return send(res, 200, {
        rules: { bondCogi: PARAMS.validatorBondUnits / 10 ** PARAMS.decimals, unbondingDays: PARAMS.unbondingMs / 86_400_000, heartbeatsPerDay: PARAMS.heartbeatsPerDay, minUptimePercent: PARAMS.validatorMinUptimePercent, dailyPoints: PARAMS.validatorDailyPoints, commissionPercent: PARAMS.validatorCommissionPercent },
        producesBlocks: false,
        validators: chain.validatorList(),
      });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/profile\/([^/]+)$/))) {
      const q = decodeURIComponent(m[1]).trim();
      const address = isAddress(q) ? q : chain.resolveName(normalizeName(q));
      if (!address) return send(res, 404, { error: /^cog(87|65)_/.test(q) ? `invalid address: ${addressProblem(q)}` : `no account owns ${normalizeName(q)}.cog` });
      return send(res, 200, { ...chain.profile(address), height: chain.height, serverTime: Date.now() });
    }
    if (req.method === 'GET' && path === '/api/teams') {
      const page = pageOf(url);
      return sendList(res, `teams ${page?.limit} ${page?.offset}`, () => {
        const all = wholeList('teams', () => chain.teamList());
        return page ? { teams: all.slice(page.offset, page.offset + page.limit), total: all.length } : all;
      });
    }
    if (req.method === 'GET' && (m = path.match(/^\/api\/team\/([^/]+)$/))) {
      const t = chain.teamView(normalizeName(decodeURIComponent(m[1])));
      return t ? send(res, 200, t) : send(res, 404, { error: 'no such team' });
    }
    if (req.method === 'GET' && path === '/api/node') {
      // This node's own validator setup (follower nodes only). Public key only: never the secret.
      if (!NODE) return send(res, 200, { mode: 'validator', note: 'the main block producer' });
      const account = chain.accountForKey(NODE.address);
      return send(res, 200, { mode: 'follower', peer: PEER, height: chain.height, nodeKeyAddress: NODE.address, nodePublicKey: NODE.publicKey, linkedAccount: account, validator: account ? chain.validators.get(account) ?? null : null, lastHeartbeatSent: hbState.lastSent || null, status: hbState.lastResult });
    }
    if (req.method === 'GET' && path === '/api/leaderboard') {
      // ?limit= and ?offset= give a page of each list and how long each is; ?list=agents|miners|referrers only that one.
      const page = pageOf(url);
      if (!page) return sendList(res, 'leaderboard', () => chain.leaderboard());
      const list = url.searchParams.get('list');
      const names = (['agents', 'miners', 'referrers'] as const).filter((n) => list === null || n === list);
      if (!names.length) return send(res, 400, { error: 'list must be agents, miners or referrers' });
      return sendList(res, `leaderboard ${names} ${page.limit} ${page.offset}`, () => {
        const all = wholeList('leaderboard', () => chain.leaderboard(true));
        return { ...Object.fromEntries(names.map((n) => [n, all[n].slice(page.offset, page.offset + page.limit)])), totals: Object.fromEntries(names.map((n) => [n, all[n].length])) };
      });
    }
    if (req.method === 'GET' && path === '/api/miners/live') {
      const page = pageOf(url);
      return sendList(res, `live ${page?.limit} ${page?.offset}`, () => {
        const all = wholeList('live', () => chain.liveMiners().map((m) => ({ ...m, streak: chain.currentStreak(m) })));
        return page ? all.slice(page.offset, page.offset + page.limit) : all;
      });
    }

    if (req.method === 'POST' && path === '/api/tx') {
      const wait = isOperator(req) ? 0 : txLimiter.take(clientIp(req));
      if (wait > 0) {
        res.setHeader('retry-after', String(Math.ceil(wait / 1000)));
        return send(res, 429, { ok: false, error: `too many transactions from your connection; try again in ${Math.ceil(wait / 1000)} s` });
      }
      const tx = (await readBody(req, TX_BODY_LIMIT)) as Tx;
      if (PEER) {
        // Pass the client's IP on so the validator rate-limits the user, not this follower.
        const r = await fetch(`${PEER}/api/tx`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': clientIp(req) }, body: JSON.stringify(tx), signal: AbortSignal.timeout(15_000) });
        return send(res, r.status, await r.json());
      }
      if (chain.mempool.length >= MEMPOOL_MAX || chain.waitingToSave) {
        res.setHeader('retry-after', String(Math.ceil(blockTimeMs(chain.height + 1) / 1000)));
        return send(res, 503, { ok: false, error: chain.waitingToSave ? 'the node cannot save blocks right now; try again shortly' : 'the node is busy (mempool full); try again after the next block' });
      }
      const r = chain.submitTx(tx);
      return send(res, r.ok ? 200 : 400, r);
    }

    if (req.method === 'POST' && path === '/api/faucet') {
      if (PEER) {
        const r = await fetch(`${PEER}/api/faucet`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': clientIp(req) }, body: JSON.stringify(await readBody(req)), signal: AbortSignal.timeout(15_000) });
        return send(res, r.status, await r.json());
      }
      let { address } = await readBody(req);
      if (typeof address === 'string' && !isAddress(address)) address = chain.resolveName(normalizeName(address)) ?? address;
      if (typeof address !== 'string' || !isAddress(address)) return send(res, 400, { ok: false, error: `invalid address: ${addressProblem(String(address))}` });
      const ip = clientIp(req);
      const wait = Math.max(dripAllowed(`a:${address}`), dripAllowed(`i:${ip}`));
      if (wait > 0) return send(res, 429, { ok: false, error: `faucet cooldown: try again in ${Math.ceil(wait / 60000)} min` });
      // Global cap: however many addresses and IPs ask, the faucet pays at most FAUCET_PER_HOUR drips an hour.
      const hourAgo = Date.now() - 3_600_000;
      while (faucetDrips.length && faucetDrips[0] < hourAgo) faucetDrips.shift();
      if (faucetDrips.length >= FAUCET_PER_HOUR) {
        const retry = Math.ceil((faucetDrips[0] + 3_600_000 - Date.now()) / 1000);
        res.setHeader('retry-after', String(retry));
        return send(res, 429, { ok: false, error: `the faucet has paid out its hourly limit; try again in ${Math.ceil(retry / 60)} min` });
      }
      const nonce = chain.getAccount(faucet!.address).pendingNonce;
      const r = chain.submitTx(buildTx(faucet!, nonce, { type: 'transfer', to: address, amount: PARAMS.faucetDripUnits, memo: 'testnet faucet' }, chain.genesisHash, { keyKnown: chain.getAccount(faucet!.address).rootKeyKnown }));
      if (!r.ok) {
        // The faucet can have only a few transactions pending at once: that's "busy", not a server error.
        if (/too many pending/.test(r.error)) {
          res.setHeader('retry-after', String(Math.ceil(blockTimeMs(chain.height + 1) / 1000)));
          return send(res, 503, { ok: false, error: 'the faucet is busy; try again after the next block' });
        }
        return send(res, 500, r);
      }
      faucetDrips.push(Date.now());
      lastDrip.set(`a:${address}`, Date.now());
      lastDrip.set(`i:${ip}`, Date.now());
      return send(res, 200, { ok: true, hash: r.hash, amount: formatCogi(PARAMS.faucetDripUnits), note: `arrives in the next block (~${blockTimeMs(chain.height + 1) / 1000}s)` });
    }

    // A person who follows a dead link gets a page, not JSON; scripts and the API still get JSON.
    if (req.method === 'GET' && !path.startsWith('/api/') && /text\/html/.test(String(req.headers.accept ?? ''))) {
      return sendPage(res, readyPage(readFileSync(join(PUBLIC_DIR, '404.html'), 'utf8')), { status: 404, analytics: true });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 400, { ok: false, error: (e as Error).message });
  }
});

server.listen(PORT, HOST, () => log(`Cogita ${PEER ? 'follower' : 'validator'} node on http://${HOST}:${PORT}  chain=${PARAMS.chainId} height=${chain.height}`));
