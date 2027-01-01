# 12. Configuration reference

Cogita Chain is configured with **environment variables** and a few **settings files** written by the
setup scripts. There is no config file for the node itself: every setting has a safe default, so
`npm run node` with no variables at all starts a working single-node testnet in `./data`.

This page lists every variable the code reads, where it is read, its default and what it changes.

## How settings flow

```mermaid
flowchart LR
  subgraph Sources
    ENV[Environment variables]
    SET[Settings files written by setup scripts<br/>server-settings.json, validator-settings.json]
    PAR[Built-in parameters<br/>src/core/params.ts]
  end
  SET -->|start.ps1 / run-windows.ps1 turn them into| ENV
  ENV --> NODE[Node<br/>src/node/server.ts]
  ENV --> WAL[Wallet CLI and MCP<br/>src/wallet/*]
  ENV --> WEB[Website server<br/>website/server.ts]
  ENV --> BOTS[Traffic bots<br/>src/tools/traffic-bots.ts]
  PAR --> NODE
  PAR --> WAL
```

Two kinds of setting exist, and the difference matters:

| Kind | Where | Can one operator change it? |
| --- | --- | --- |
| **Consensus parameters** | `src/core/params.ts` (block time, rewards, bonds, caps, prices) | **No.** Every node must use the same values or they reject each other's blocks. Changing one is a hard fork (a `[consensus]` pull request, see [Contributing](16-contributing.md)). |
| **Node policy** | Environment variables below (ports, rate limits, faucet budget, proxy trust) | **Yes.** Each operator picks their own; other nodes never see them. |

The one environment variable that changes consensus is `COGITO_DEV_FAST`, and it does so on purpose: it
switches to a *different chain* (`cogito-devnet`) that never talks to the testnet.

## Node (`npm run node`)

Read in `src/node/server.ts`, `src/node/clientip.ts`, `src/node/keystore.ts` and `src/core/*`.

| Variable | Default | What it does |
| --- | --- | --- |
| `COGITO_DATA` | `./data` (current folder) | Folder for the chain, keys, hub accounts and logs. See [data folder](02-repository-layout.md). Keep it **outside** the code folder in production. |
| `COGITO_PORT` | `7777` | TCP port of the HTTP server (API, pages, MCP hub). |
| `COGITO_HOST` | `0.0.0.0` | Address to listen on. Set `127.0.0.1` when a tunnel or reverse proxy on the same machine is the only way in (all setup scripts do this). |
| `COGITO_PEER` | not set | URL of another node. When set, this node is a **follower**: it downloads and checks every block from the peer and forwards transactions to it instead of producing blocks. See [Blocks and consensus](05-blocks-and-consensus.md). |
| `COGITO_DEV_FAST` | not set | `1` starts a local development chain: chain id `cogito-devnet`, 1-second blocks, 2-second faucet cooldown, puzzle v2 from round 0. Never use it for the testnet. |
| `COGITO_NEW_SITE` | on | `0` serves the classic pages at `/` instead of the React site in `website/dist`. The new site is only used if `website/dist/index.html` exists. |
| `COGITO_TX_RATE_PER_MIN` | `30` | Transactions per minute accepted from one client IP (token bucket refill rate). |
| `COGITO_TX_RATE_BURST` | `20` | Bucket size: how many transactions one IP may send at once before the per-minute rate applies. |
| `COGITO_READ_RATE_PER_MIN` | `900` | API reads (`GET /api/…`) per minute from one client IP. Requests from the same machine without a proxy header are not limited. |
| `COGITO_READ_RATE_BURST` | `300` | API reads one IP may make at once before the per-minute rate applies. |
| `COGITO_SYNC_RATE_PER_MIN` | `60` | Full-block downloads (`/api/blocks/from/…`, up to 200 blocks for a follower) per minute from one client IP. |
| `COGITO_SYNC_RATE_BURST` | `60` | Full-block downloads one IP may start at once. |
| `COGITO_PRUNE_ANSWERS` | off | `1`: once an hour, delete the signature files of batched mining answers older than 7 days. Only for `blocks.slim`, and only blocks after the batching height. They cannot be brought back. |
| `COGITO_MEMPOOL_MAX` | `5000` | Mempool size at which new transactions are refused with "the node is busy". |
| `COGITO_FAUCET_PER_HOUR` | `200` | Global faucet budget: drips per hour across all addresses and IPs. |
| `COGITO_HUB_JOIN_PER_MIN` | `2` | Hub sign-ups per minute per IP (browser and hosted-connector miners). |
| `COGITO_HUB_JOIN_BURST` | `6` | Hub sign-ups one IP may make at once. |
| `COGITO_TRUST_PROXY` | on | `0` ignores `CF-Connecting-IP` and `X-Forwarded-For` completely. Otherwise those headers count **only** when the request arrives from loopback or from an address in `COGITO_TRUSTED_PROXIES`. |
| `COGITO_TRUSTED_PROXIES` | empty | Comma-separated IPs (besides loopback) whose forwarding headers are believed, for example follower nodes that forward transactions. |
| `COGITO_KEYS_PASSWORD` | not set | Password that encrypts the node's own validator and faucet keys (`keys.protected.json`, scrypt + AES-256-GCM) on macOS and Linux. On Windows DPAPI is used instead and no password is needed. |
| `COGITO_KEYS_PROTECT` | on | `0` stores node keys as plain `keys.json` (not recommended). |
| `COGITO_CRYPTO` | not set | `noble` turns off OpenSSL and uses the pure-JavaScript library for signing and checking signatures. |
| `COGITO_DOVETAIL_BIN` | `native/dovetail/target/release/cogita-dovetail` | The Dovetail program. Needed only once signature proofs are switched on; `COGITO_DOVETAIL_BIN_V<n>` for later versions. |
| `COGITO_KEEP_ORIGINAL_SIGNATURES` | off on followers | `1`: a follower also keeps the original signatures of folded transactions for an hour. The validator always does. |
| `COGITO_PRIVATE_BIN` | `native/private/target/release/cogita-private` | The private-pool program. Needed only once private transfers are switched on. |

With `COGITO_DEV_FAST=1`, these give a feature that is switched off a start height on a local devnet: `COGITO_DEV_DOVETAIL_HEIGHT` (and `COGITO_DEV_DOVETAIL_UNTIL`), `COGITO_DEV_THROUGHPUT_HEIGHT`, `COGITO_DEV_FEES_HEIGHT`, `COGITO_DEV_STORAGE_HEIGHT`, `COGITO_DEV_STORAGE_REWARD_HEIGHT`, `COGITO_DEV_STORAGE_RULE_HEIGHT` (the storage rule for mining), `COGITO_DEV_PRIVACY_HEIGHT`. `COGITO_DEV_STORAGE_HOLD` sets the percentage of the history each account keeps there.

### How the client IP is decided

Rate limits and faucet cooldowns are keyed by the client's IP, so the node has to know who is really
calling. `src/node/clientip.ts` decides:

```mermaid
flowchart TD
  A[Request arrives] --> B{COGITO_TRUST_PROXY = 0?}
  B -- yes --> S[Use the socket address]
  B -- no --> C{Socket address is loopback<br/>or in COGITO_TRUSTED_PROXIES?}
  C -- no --> S
  C -- yes --> D{CF-Connecting-IP header?}
  D -- yes --> CF[Use CF-Connecting-IP]
  D -- no --> E{X-Forwarded-For header?}
  E -- yes --> L[Use the LAST entry<br/>the one the proxy appended]
  E -- no --> S
  S --> G[IPv6 addresses are grouped by their /64]
  CF --> G
  L --> G
```

A client that talks to the node directly cannot fake its address with a header, because headers are
ignored unless the connection itself comes from a trusted proxy.

### Node key protection

```mermaid
flowchart TD
  A[Node starts] --> P{COGITO_KEYS_PROTECT = 0?}
  P -- yes --> PLAIN[keys.json in plain text<br/>warning in the log]
  P -- no --> W{COGITO_KEYS_PASSWORD set?}
  W -- yes --> SCRYPT[keys.protected.json<br/>scrypt + AES-256-GCM]
  W -- no --> WIN{Windows?}
  WIN -- yes --> DPAPI[keys.protected.json<br/>DPAPI: this Windows user on this computer]
  WIN -- no --> PLAIN
```

An old `keys.json` is migrated automatically: encrypted, decrypted again, compared, and only then
deleted. To back the keys up (needed to move a DPAPI-protected node to another machine):

```bash
COGITO_DATA=/path/to/data npx tsx src/tools/node-keys.ts status
COGITO_DATA=/path/to/data npx tsx src/tools/node-keys.ts export /safe/offline/keys-backup.json
```

To restore: delete `keys.protected.json`, put the backed-up `keys.json` in the data folder, start the
node. It is protected again automatically.

## Wallet CLI and MCP connector

Read in `src/wallet/client.ts`, `src/wallet/cli.ts`, `src/wallet/mcp.ts`, `src/wallet/connect.ts` and
`src/wallet/brand.ts`.

| Variable | Default | What it does |
| --- | --- | --- |
| `COGITO_NODE` | `https://cogitachain.com` (or `http://localhost:7777` when `COGITO_DEV_FAST=1`) | Which node the wallet talks to. |
| `COGITO_HOME` | `~/.cogito` | Folder holding `keystore.json` and `mcp-token`. |
| `COGITO_WALLET` | not set | Another way to pick the wallet: a file path whose **parent folder** becomes the wallet home (the keystore is always `keystore.json` in that folder). `COGITO_HOME` wins when both are set. |
| `COGITO_PASSWORD` | not set | Keystore password for the CLI, so scripts do not prompt. Anyone who can read the environment can read it, so use it only on machines you control. |
| `COGITO_MCP_HTTP_PORT` | not set (`8787` with `--http`) | Runs the MCP connector in **remote mode** on `127.0.0.1:<port>/mcp/<token>`. |
| `COGITO_MCP_TOKEN` | contents of `~/.cogito/mcp-token`, else a random one | The secret path segment of the remote MCP URL. |
| `COGITO_DEV_FAST` | not set | `1` makes the wallet use devnet parameters and `http://localhost:7777`. |
| `NO_COLOR` | not set | Any value turns off coloured terminal output. |
| `APPDATA` | set by Windows | Used by `connect` to find Claude Desktop's config on Windows. |

## Website server (`website/`)

Read in `website/server.ts`.

| Variable | Default | What it does |
| --- | --- | --- |
| `COGITA_NODE_URL` | `https://cogitachain.com` | The node the website proxies its `/api/*` calls to. Point it at `http://127.0.0.1:7777` when the site runs next to a node. |
| `PORT` | `3000` | Port of the Express server. |
| `TRUST_PROXY` | off | `1` sets Express `trust proxy` so rate limits see the real client behind one proxy hop. A `CF-Connecting-IP` header is always used when present. |
| `NODE_ENV` | not set | `production` (or the `--production` flag, which `npm start` passes) serves the built files from `dist/` instead of running Vite in development mode. |

Note the prefix: the website uses `COGITA_` while the node uses `COGITO_`. They are separate programs.

## Validator node installers

`scripts/validator/setup.sh` (macOS and Linux):

| Variable | Default | What it does |
| --- | --- | --- |
| `COGITA_PEER` | `https://cogitachain.com` | Node to follow (becomes `COGITO_PEER`). |
| `COGITA_DIR` | `~/cogita-validator` | Where the code is cloned. |
| `COGITA_DATA_DIR` | `~/cogita-validator-data` | Chain data, node key and `node.log` (becomes `COGITO_DATA`). |
| `COGITA_PORT` | `7787` | Local port (becomes `COGITO_PORT`). The node always listens on `127.0.0.1`. |

`scripts/validator/setup-windows.ps1` takes the same settings as parameters (`-Peer`, `-Dir`, `-DataDir`,
`-Port`) with the same defaults under `%USERPROFILE%`, and saves them in
`<DataDir>\validator-settings.json` (`{ Peer, Dir, DataDir, Port }`). `run-windows.ps1` reads that file
at every start and sets `COGITO_PEER`, `COGITO_DATA`, `COGITO_PORT` and `COGITO_HOST=127.0.0.1`.

## Main testnet server installer (Windows)

`scripts/windows/setup.ps1` parameters:

| Parameter | Default | What it does |
| --- | --- | --- |
| `-PublicUrl` | none | Your permanent `https://` address when Cloudflare already runs your named tunnel as a Windows service. |
| `-TunnelToken` | none | Token of a named Cloudflare tunnel that the script should run itself. |
| `-Dir` | `%USERPROFILE%\cogito` | Code folder. |
| `-DataDir` | `%USERPROFILE%\cogito-data` | Chain data and the **secret** validator and faucet keys. |

They are remembered in `<DataDir>\server-settings.json` (`{ TunnelToken, PublicUrl, Dir, DataDir }`), so
running setup again to update keeps them. Older installs used an earlier file name, which the scripts still read as a fallback. `start.ps1` runs the node with `COGITO_HOST=127.0.0.1` on port 7777.

## Traffic bots

`src/tools/traffic-bots.ts` (run on the node's own machine only):

| Variable | Default | What it does |
| --- | --- | --- |
| `COGITO_NODE` | `http://127.0.0.1:7777` | Node to send to. |
| `COGITO_DATA` | `./data` | The node's data folder (bots read the faucet key and admin token from it). |
| `BOTS` | `5` | Number of bot accounts. |
| `BOT_DAILY_TX` | `40` | Random transfers per bot per day. |
| `BOT_BURSTS` | `3` | Stress bursts per day, at least 3 hours apart. |
| `BURST_SECONDS` | `60` | Length of each burst. |
| `BURST_HELPERS` | `20` | Extra helper accounts per bot during a burst. |

## Consensus parameters (for reference)

These live in `src/core/params.ts` and are the same on every node. They are listed here so you can find
them, not so you can change them.

| Parameter | Testnet | Devnet (`COGITO_DEV_FAST=1`) |
| --- | --- | --- |
| `chainId` | `cogito-testnet-1` | `cogito-devnet` |
| `blockTimeMs` | 20 000 (20 s) | 1 000 (1 s) |
| `upgrade.fromHeight` | 103 596 | none, or `COGITO_DEV_UPGRADE_HEIGHT` |
| `upgrade.blockTimeMs` | 8 000 (8 s) | 400 (0.4 s) |
| `puzzleV2FromRound` | 25 000 | 0 |
| `faucetCooldownMs` | 1 hour | 2 seconds |
| `dovetail.fromHeight`, `untilHeight` | 124,948 on the testnet; `untilHeight` not set | `COGITO_DEV_DOVETAIL_HEIGHT`, `COGITO_DEV_DOVETAIL_UNTIL` |
| `dovetail.minSignatures` | 25 | 25 |
| `throughput.fromHeight` | not set (off) | `COGITO_DEV_THROUGHPUT_HEIGHT` |
| `throughput.blockTimeMs`, `maxTxPerBlock` | 8 000, 2 500 | 400, 2 500 |
| `fees.fromHeight` | 124,948 on the testnet | `COGITO_DEV_FEES_HEIGHT` |
| `fees.unitsPerByte`, `maxBlockBytes`, `maxMemoBytes` | 5, 2 000 000, 64 | same |
| `storage.fromHeight` | 168,148 on the testnet | `COGITO_DEV_STORAGE_HEIGHT` |
| `storage.pledge.ruleFromHeight` | 200,548 on the testnet | `COGITO_DEV_STORAGE_RULE_HEIGHT` |
| `storage.epochBlocks` | 10 800 | 20 |
| `privacy.fromHeight` | 168,148 on the testnet | `COGITO_DEV_PRIVACY_HEIGHT` |
| `privacy.poolUnits` | 10, 100, 1 000 COGITA | same |
| `privacy.minDelayBlocks` | 450 | 3 |

A switched-off feature gets its start height in a release: the height is a consensus change, and every node must update before it.

All other numbers (round reward, points, referral shares, validator bond, name prices and so on) are
explained, with their values, in the chapters that use them: [Proof of Thought](06-proof-of-thought.md),
[Points, referrals and quests](07-points-referrals-quests.md), [Staking and validators](08-staking-and-validators.md)
and [Names and teams](09-names-and-teams.md).
