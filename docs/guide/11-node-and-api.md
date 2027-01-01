# 11. Node internals and HTTP API

`src/node/server.ts` is one Node.js program built on the standard `http` module (no web framework). This chapter explains its start-up, its request handling, and every HTTP endpoint.

## Start-up sequence

```mermaid
flowchart TB
  A["Read settings from environment variables<br/>(COGITO_DATA, COGITO_PORT, COGITO_PEER …)"] --> B["Create data folder;<br/>create or read data/admin-token"]
  B --> C{"COGITO_PEER set?"}
  C -- "no (validator)" --> D["genesis.json missing?<br/>→ create validator + faucet keys and genesis"]
  D --> E["Load node keys (keystore.ts)"]
  C -- "yes (follower)" --> F["genesis.json missing?<br/>→ download GET {peer}/api/genesis"]
  E --> G["new Chain(genesis)"]
  F --> G
  G --> H["Replay the saved chain<br/>(exit with repair advice if it fails)"]
  H --> I{"Validator?"}
  I -- yes --> J["Start the mining hub and hosted MCP;<br/>start the block timer (8 s)"]
  I -- no --> K["Start the 3 s sync loop;<br/>create validator-node-key.json;<br/>start the heartbeat checker (every 60 s)"]
  J --> L["Listen on COGITO_HOST:COGITO_PORT"]
  K --> L
```

## Request handling order

Every request goes through one handler in this order. The first match answers.

1. `OPTIONS` → `204` (CORS pre-flight).
2. `/mcp/hub/<40-hex token>` → hosted MCP connector (validator only).
3. `/api/hub/*` and `/m/*` → mining hub (validator only; followers answer 404).
4. Any other `GET` not under `/api/`:
   - a trailing slash on a page is redirected (`301`) to the path without it;
   - `/` → the new website (`website/dist/index.html`) if built and `COGITO_NEW_SITE` is not `0`, else the classic page;
   - new-site files under `/assets/`, `/brand/` and `robots.txt`, `sitemap.xml`, `site.webmanifest`;
   - a page from `PAGES` (`/classic`, `/scan`, `/points`, `/mine`, `/privacy`, `/roadmap`, `/validators`, `/u`, `/pay`, `/teams`, also with `.html`);
   - a download (`/downloads/cogita-validator-windows.cmd`, `/downloads/cogita-validator.sh`);
   - a shared asset (`/logo.png`, `/brand.js`, `/mine.js`, …).
5. `/api/*` routes (below).
6. Anything else → `404 {"error":"not found"}`. An exception anywhere → `400 {"ok":false,"error":"<message>"}`.

Conventions for every JSON response:

- `content-type: application/json` and `access-control-allow-origin: *`, so pages hosted elsewhere can call the API.
- Request bodies are JSON, at most **64 KB**.
- Amounts with a `Units` suffix are integers in units (1 COGITA = 1,000,000 units); `…Cogi` values are in COGITA; `balance` strings are formatted for display.
- Times are Unix milliseconds.

Shared scripts and styles are served with `?v=<hash of their content>` rewritten into each page, so browsers and Cloudflare keep them for good and fetch fresh copies only after a change. Pages carry an `ETag`; an unchanged page is answered with `304`. Hashed new-site assets are cached for a year.

## HTTP API reference

### Network

#### `GET /api/status`

The one call a client needs to orient itself.

```json
{
  "chainId": "cogito-testnet-1",
  "genesisHash": "9f0c…",
  "signing": "OpenSSL 3.5 (hardened)",
  "ticker": "COGITA",
  "mode": "validator",
  "height": 104564,
  "tipHash": "…",
  "lastBlockTime": 1765400000000,
  "blockTimeMs": 8000,
  "roundBlocks": 10,
  "upgrade": { "fromHeight": 103596, "active": true, "blockTimeMs": 8000, "roundBlocks": 10, "roundRewardCogi": 200 },
  "mining": { "nextHeight": 104565, "commitRound": 51894, "commitClosesAfterHeight": 104566, "blocksLeftToCommit": 2,
              "revealRound": 51893, "revealClosesAfterHeight": 104566, "puzzle": { … }, "secondsLeftToCommit": 13 },
  "roundRewardCogi": 200,
  "supplyCogi": "2,345,600",
  "namesClaimed": 812,
  "burnedCogi": 12450,
  "signatureAlgs": ["ML-DSA-87", "ML-DSA-65"],
  "mempool": 3,
  "liveMiners": 42,
  "totalMiners": 1830,
  "roundsSettled": 51893,
  "stakedCogi": 410000,
  "validators": { "active": 7, "bondCogi": 50000 },
  "teams": 21
}
```

`signing` reads `noble (pure JavaScript)` when the OpenSSL backend is not in use. `mode` is `validator` or `follower`.

It also has `throughput`, `signatureProofs` (`fromHeight`, `active`, `minSignatures`, `program`), `privateTransfers` (`fromHeight`, `program`) and `batching`; `fromHeight` is `null` while a feature has no start height. From version 0.7.0 it adds `nodeVersion`, `upgradeRelease` (the version that carries the scheduled heights) and `upgrades`: one entry per scheduled upgrade with `id`, `title`, `fromHeight` (the last block under the old rules), `plannedFor` (the UTC time the height was picked for), `summary`, `live` and `blocksLeft`. The website counts down from it. `GET /api/storage` also gives `pledge` (the storage rule's numbers) and `historyBytes`; `GET /api/storage/account/<address>` gives the account's `pledge` and `rule`: `{ruleFromHeight, pledge, lastProofHeight, ready, notice}`.

#### `GET /api/genesis`

The genesis document (see [Genesis](05-blocks-and-consensus.md#genesis)).

#### `GET /api/node`

On a follower: `{ mode: "follower", peer, height, nodeKeyAddress, nodePublicKey, linkedAccount, validator, lastHeartbeatSent, status }`. On the validator: `{ mode: "validator", note: "the main block producer" }`. Never returns a secret.

### Blocks and transactions

| Endpoint | Returns |
|---|---|
| `GET /api/blocks?limit=N` | The newest N block summaries, newest first (default 20, at most 100); `&before=<height>` for the ones below that height: `{height, hash, prevHash, timestamp, txCount, proposer, stateRoot, bytes}` |
| `GET /api/txs?limit=N` | The newest N transactions, newest first (default 20, at most 50), each with its `height`, `index` in the block and `time`. `&before=<height>.<index>` gives the older ones, `&after=` the newer ones. The number of all transactions is in the `x-total-count` header |
| `GET /api/blocks/from/:height?limit=N` | **Full** blocks from `height` upwards (default 100, at most 500 blocks or 16 MB). `&format=packed` sends them in about half the bytes. Used by followers to sync. `503` while old signatures are fetched from the archive (try again shortly); `410` if this node no longer has them |
| `GET /api/block/:heightOrHash` | One block summary plus `signature`, `signaturesArchived` and `txs` (each a tx summary). `signature` is `null` while archived |
| `GET /api/tx/:hash` | A tx summary plus `status: "confirmed"` with `height` and `time`, or `status: "pending"`; 404 if unknown |

| `GET /api/block/:height/original-signatures` | From block 124,949, when Dovetail proofs start. The original signatures of the transactions folded into that block's proof, kept for about an hour: `{height, signatures: [{hash, signature}]}`; 404 once gone |

A **tx summary** is `{hash, height, from, type, nonce, alg, timestamp, payload, bytes}`.

#### `POST /api/tx`

Submits a signed transaction (format in [Transactions](04-transactions.md#format)).

| Response | Meaning |
|---|---|
| `200 {"ok":true,"hash":"…"}` | Accepted into the mempool |
| `400 {"ok":false,"error":"…"}` | Refused; `error` says why (`bad nonce: expected 4`, `insufficient balance`, …) |
| `429` + `Retry-After` | Too many requests from this IP (default 30 per minute, burst 20) |
| `503` + `Retry-After` | The mempool is full (default 5,000); try after the next block |

On a follower the request is forwarded to the peer with `x-forwarded-for` set to the client's IP, and the peer's answer is returned. Tools on the node's own machine can send the `x-cogito-admin: <data/admin-token>` header to skip the per-IP limit (validation and the mempool cap still apply).

### Accounts

| Endpoint | Returns |
|---|---|
| `GET /api/account/:address` | `{address, name, names, namesUnlocked, balanceUnits, balance, nonce, nextNonce, referrer, rootKeyKnown, keys, mining}`. `keys` lists registered keys (`address`, `role`, `alg`, `publicKey`, `expiresAt`, `dailyLimitUnits`, `label`, `addedAtHeight`). `mining` is the account's mining stats with its current streak, or `null`. |
| `GET /api/account/:address/txs?limit=N&offset=M` | The account's transactions, newest first (`limit` 1–200, default 50), each with `direction: "in"` or `"out"`. The total is in the `X-Total-Count` header. |
| `GET /api/profile/:addressOrName` | Everything a profile page shows: names, balance, points by source, rank, mining stats, staking, validator record, quests, team |
| `GET /api/points/:addressOrName` | The full points report ([Points](07-points-referrals-quests.md#where-to-read-points)) |

Accounts that have never been used return zero balances, not 404.

### Mining

| Endpoint | Returns |
|---|---|
| `GET /api/puzzle` | `{round, puzzle, commitClosesAfterHeight, height, howToAnswer}` for the open round |
| `GET /api/round/:k` | `{round, puzzle, result}`; `result` is `null` until settled, then `{round, puzzleKind, difficulty, commits, reveals, solvers: [{address, agent, points}], rewardEachUnits, settledAtHeight}` |
| `GET /api/rounds?limit=N` | The last N settled rounds (default 10, at most 50), newest first, each with its `prompt`. `&offset=` skips the newest ones; `&summary=1` leaves out `solvers` and gives their number as `correct`. Total in `x-total-count` |
| `GET /api/leaderboard` | `{agents, miners, referrers}`: every AI model label with attempts, solves and solve rate; the top 100 miners by points; the top 50 referrers. With `?limit=N&offset=M` (at most 100 a page) it gives that part of the full lists and `totals`; `&list=agents`, `miners` or `referrers` gives only that one |
| `GET /api/miners/live` | Accounts active in the last 3 rounds, with their current streak. `?limit=N&offset=M` for a page |

### Names, teams, validators

| Endpoint | Returns |
|---|---|
| `GET /api/name/:name` | Validity, reservation, availability, owner, price ([example](09-names-and-teams.md#api-and-cli)) |
| `GET /api/resolve/:nameOrAddress` | `{address, name}`; 404 with a helpful error for unknown names or mistyped addresses |
| `GET /api/names` | `{total, burnedCogi, recent}` (the 50 newest claims) |
| `GET /api/teams` | All teams, best first. `?limit=N&offset=M` gives `{teams, total}` |
| `GET /api/team/:name` | One team with members; 404 if none |
| `GET /api/validators` | `{rules, producesBlocks: false, validators}` |

### History store and private pools (after block 168,148)

These answer on every node, and show empty lists until their feature has a start height.

| Endpoint | Returns |
|---|---|
| `GET /api/storage` | The history store's rules (`on`, `fromHeight`, `epochBlocks`, `dataPieces`, `sliceBytes`, `holdPercent`, `proofEveryBlocks`, `rewardCogi`, …) and `epochs`: every epoch root carried so far |
| `GET /api/storage/epoch/:epoch/roots` | The Merkle roots of that epoch's 32 pieces |
| `GET /api/storage/epoch/:epoch/piece/:piece` | One piece, as bytes |
| `GET /api/storage/account/:address` | The account's proofs so far (`lastHeight`, `count`, `paidUnits`) and which pieces it keeps |
| `GET /api/private` | `on`, `fromHeight`, `minDelayBlocks`, `program`, and each pool with its amount, deposits, withdrawals and newest roots |
| `GET /api/private/pool/:n` | One pool: `units`, `deposits`, `withdrawals`, `roots` (the last 20, each with its `height` and how many `leaves` it covers) |
| `GET /api/private/pool/:n/leaves` | Every deposit's commitment in order, which a wallet needs to prove a withdrawal |
| `GET /api/private/nullifier/:hex` | `{nullifier, spentAtHeight}`; `null` if not spent |

Once private transfers are on, `POST /api/tx` takes bodies up to about 860 KB, because a withdrawal carries a proof of about 220 KB.

### Faucet

#### `POST /api/faucet`

Body: `{ "address": "<address or name>" }`. Sends **25 COGITA** from the faucet account.

| Response | Meaning |
|---|---|
| `200 {"ok":true,"hash":"…","amount":"25","note":"arrives in the next block (~8s)"}` | Drip submitted |
| `400` | Not a valid address (and not a known name) |
| `429` | Cooldown: once per hour **per address and per IP** (`faucet cooldown: try again in N min`), or the global limit of 200 drips per rolling hour |
| `503` + `Retry-After` | The faucet already has 8 drips pending; try after the next block |

Followers forward faucet requests to their peer.

### Mining hub

`POST /api/hub/join`, `GET /api/hub/me`, `POST /api/hub/answer`, the `/m/<token>` mining link and the `/mcp/hub/<token>` connector are documented in [Wallets and AI clients](10-wallets-and-clients.md#the-mining-hub-srcnodehubts).

## Spam protection

All limits are node **policy**: changing them never changes which blocks are valid.

```mermaid
flowchart LR
  R["Request"] --> IP["clientip.ts:<br/>real client IP"]
  IP --> TB["ratelimit.ts:<br/>token bucket per IP"]
  TB --> MP{"Mempool<br/>below max?"}
  MP --> AD["Chain.submitTx:<br/>cheap checks first,<br/>signature once"]
```

- **Client IP** (`clientip.ts`): `CF-Connecting-IP`, else the **last** `X-Forwarded-For` entry, but only when the connection comes from loopback (a Cloudflare tunnel or reverse proxy on the same machine) or from an address in `COGITO_TRUSTED_PROXIES`. A client connecting directly cannot fake its IP. `COGITO_TRUST_PROXY=0` ignores these headers. IPv6 clients are grouped by /64, so one machine cannot rotate through its addresses.
- **Token bucket** (`ratelimit.ts`): each IP has `burst` tokens refilled at `perMinute`; memory is bounded (`ratelimit` tests).
- **Mempool cap** (`COGITO_MEMPOOL_MAX`) and the per-account limit of 8 pending transactions.
- **Faucet:** per-address and per-IP cooldown and a global hourly cap.
- **Hub sign-ups:** 2 per minute per IP, burst 6.

Settings are listed in the [Configuration reference](12-configuration.md).
