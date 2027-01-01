# 2. Repository layout

Every file in the repository, grouped by purpose. Paths are relative to the repository root.

```text
COGITOBUILD/
├── src/
│   ├── core/          the protocol: deterministic rules shared by every program
│   ├── node/          the node: HTTP server, block loop, hub, keystore, web pages
│   ├── wallet/        the wallet library, CLI, local MCP server and AI-app set-up
│   ├── web/           browser code, bundled into src/node/public/*.js
│   ├── wallet-app/    the wallet app with AI chat (/wallet, Windows, Mac, extension, Android, iOS)
│   ├── useful-work/   the useful-work router: solver and verifier picks for paid AI tasks (switched off, shadow only)
│   └── tools/         operator tools: node key backup, traffic bots, proof checks, storage miner, private transfers
├── bin/               npm entry points (cogito-wallet, cogito, cogito-mcp)
├── test/              node:test test suites
├── website/           the React home page (separate npm project)
├── native/            Rust programs the node runs once their feature is on: dovetail (signature proofs), private (private pools)
├── apps/              Windows and Mac desktop app, browser extension, Android and iOS projects for the wallet app
├── scripts/           installers and helpers (Windows server, validator nodes, docs builders)
├── docs/              specification, whitepaper, user guide, this developer guide
├── assets/            brand images used by the README
├── .github/           CI, MCP registry publishing, issue and PR templates
├── *.cmd              one-click Windows helpers for the Cogita server
├── Dockerfile         container image for a node
└── server.json        MCP registry entry for the hosted connector
```

## `src/core`: the protocol

Pure, deterministic code. Nothing here opens a socket or reads the clock for consensus decisions. Every node, wallet and test imports it.

| File | What it contains |
|---|---|
| `params.ts` | **Every protocol constant** in one `PARAMS` object: chain ID, block time, round length, rewards, points, referral rates, name prices, staking and validator rules, quests, block and mempool limits. Also the dev-chain switch (`COGITO_DEV_FAST=1`). |
| `crypto.ts` | ML-DSA key generation, signing and verification (`@noble/post-quantum`), SHA3-256, address format with checksum, `canonicalJson`, random hex, and a hook to plug in a faster signing backend. |
| `native-mldsa.ts` | Optional signing through Node's built-in OpenSSL (Node 24+), which is hardened against timing attacks. Builds a seed-only PKCS#8 key, self-tests against the pure-JS implementation, and switches itself on only if the test passes. `COGITO_CRYPTO=noble` turns it off. |
| `keys.ts` | 24-word recovery phrases (BIP39), key derivation for the root, device and mining keys, scrypt + AES-256-GCM password encryption, and the `COGITO1-…` backup string. |
| `tx.ts` | The transaction type, the 19 payload types, signing bytes, transaction hash, `buildTx` / `buildTxFor`, stateless checks (`checkTxStateless`), name rules and prices, answer normalisation and the mining commitment. |
| `puzzle.ts` | The deterministic puzzle generator. Version 1 (7 families, frozen) and version 2 (adds 3 families), chosen by round number. |
| `block-store.ts` | The interface a chain uses to save and read full blocks, with an in-memory version for tests and tools. |
| `schedule.ts` | Which rules hold at a height: the eras of block time and round length, and whether each switched-off feature is on. |
| `aggregate.ts` | The interface for signature proofs (Dovetail), one per version, and the padding rules. |
| `erasure.ts`, `merkle.ts`, `history.ts` | The miner history store: Reed-Solomon pieces, the SHA3 Merkle tree, epochs, who keeps which piece, and storage proofs. |
| `private.ts` | Private transfers: the proof backend interface, withdrawal binding, notes, and ML-KEM viewing keys. |
| `chain.ts` | The `Chain` class: genesis, accounts, keys, mempool, block production and validation, mining rounds and settlement, points, referrals, quests, staking, validators, heartbeats, teams, the state root, and the read models the API serves (leaderboards, profiles, points reports). |

## `src/node`: the node

| File | What it contains |
|---|---|
| `server.ts` | The node program. Reads settings from environment variables, loads or creates genesis and keys, replays `blocks.jsonl`, runs the **validator loop** (a block every 8 s; 20 s up to block 103,596) or the **follower loop** (sync every 3 s), sends **heartbeats** for linked validator nodes, serves the **HTTP API**, the web pages and downloads, the **faucet**, the **mining hub** routes and the **hosted MCP** endpoint. |
| `block-file.ts` | The saved chain on disk (`blocks.jsonl`): writes and flushes each block, keeps an index of where blocks and transactions sit, and reads them back on request. |
| `pack.ts`, `compact.ts` | Lossless packing for blocks, and the conversion between the three saved forms. Used by `src/tools/compact-chain.ts`. |
| `packed-blocks.ts` | Blocks on their way to another node, in about half the bytes of the JSON. |
| `signature-workers.ts` | Checks the signatures of incoming blocks on other threads. |
| `slim-file.ts` | The saved chain with its signatures in separate files (`blocks.slim` and `signatures/`). Checks signatures it reads back against the transaction hashes. |
| `signature-archive.ts` | Fetches archived signature files back when another node asks for full blocks. |
| `open-chain.ts` | Opens a data folder in whichever form it has. |
| `repair.ts` | Rebuilds a saved chain with missing or damaged blocks from another node's copy. Used by `src/tools/repair-chain.ts`. |
| `hub.ts` | The **mining hub**. Lets browser and AI-app users mine without installing anything: the hub holds a *mining-only* key per user (it can never move coins), commits their answers and reveals them automatically. Saves to `data/hub.json`. |
| `dovetail.ts`, `private.ts` | Run the Dovetail and private-pool programs in `native/`, and refuse one built from another commit than `params.ts` pins. |
| `original-signatures.ts` | Keeps the original signatures of folded transactions for an hour. |
| `verify-chain.ts` | Checks every signature proof in a saved chain again. |
| `docs-pages.ts` | The documentation as web pages at `/docs`, made from the Markdown in `docs/`. |
| `hub-mcp.ts` | The **hosted MCP connector** at `/mcp/hub/<token>`: mining tools (`cogito_get_puzzle`, `cogito_submit_answer`, `cogito_mining_status`, `cogito_wallet`), read tools (`cogito_check_name`, `cogito_payment_link`, `cogito_approval_status`) and request tools (`cogito_request_send`, `_stake`, `_name`, `_team`) that only ask the person to confirm in the wallet app, over Streamable HTTP, backed by the hub. |
| `keystore.ts` | Protects the node's own secret keys (validator and faucet) at rest: Windows DPAPI, or scrypt with `COGITO_KEYS_PASSWORD`, or plain JSON with a warning. Migrates and verifies safely. |
| `clientip.ts` | Works out the real client IP for rate limiting. Trusts proxy headers only from loopback or listed proxies; groups IPv6 by /64. |
| `ratelimit.ts` | A small token-bucket rate limiter with bounded memory. |
| `public/` | The node's own web pages and assets. See below. |

### `src/node/public`

| File | Served at | What it is |
|---|---|---|
| `index.html` | `/` (or `/classic` when the new website is built) | The classic project home page |
| `mine.html` + `mine.js` | `/mine` | Browser wallet and miner. `mine.js` is **generated** from `src/web/mine.ts` by `npm run build:web` |
| `scan.html` | `/scan` | Cogita Scan, the block explorer |
| `miners.html` | `/miners` | AI miners: leaderboards, live miners, rounds, open puzzle |
| `points.html` | `/points` | Season 1 points, caps, referral tree and ledger |
| `validators.html` | `/validators` | Testnet validators, bonds, uptime, how to run one |
| `teams.html` | `/teams` | Mining teams |
| `profile.html` | `/u` | Public profile for an address or name (`/u#cogito.cog`) |
| `wallet.html` + `wallet.css` + `wallet.js` | `/wallet` | Wallet app with AI chat. `wallet.js` is **generated** from `src/wallet-app/main.ts` by `npm run build:web` |
| `pay.html` + `qr.js` | `/pay` | Payment request links with a QR code. `qr.js` is generated from `src/web/qr.ts` |
| `roadmap.html` | `/roadmap` | Roadmap page; its lists are generated from `docs/ROADMAP.md` by `npm run build:roadmap` |
| `privacy.html` | `/privacy` | Privacy policy, generated from `docs/PRIVACY.md` (a test checks they match) |
| `brand.css`, `brand.js`, `lists.js`, `links.js` | shared | Shared styles, header and footer, paged lists, and the social/project links |
| `*.png` | shared | Logo, wordmark and favicon |

## `src/wallet`: user software

| File | What it contains |
|---|---|
| `client.ts` | The **wallet library** used by both the CLI and the MCP server: wallet files in `~/.cogito`, unlocking, building and sending every transaction type, the mining key, commit and automatic reveal, the faucet, history, names, staking, validators, teams, and the approval queue. |
| `cli.ts` | The **`cogito-wallet` command line** (`npm run wallet -- <command>`). |
| `mcp.ts` | The **local MCP wallet server** (`npm run mcp`, binary `cogito-mcp`). Runs over stdio for desktop AI apps, or over HTTP with a secret path (`--http`) for remote use. Thirteen tools. Anything that spends coins only creates a request that a person approves in the CLI. |
| `connect.ts` | `npm run connect`: prints the MCP configuration for each AI app, and `--install <app>` writes it into Claude Desktop, Cursor, Gemini CLI or VS Code settings. |
| `brand.ts` | Terminal colours and banner used by the CLI. |

## `src/wallet-app`: the wallet app with AI chat

One web app, bundled into `src/node/public/wallet.js` and packaged as the Windows and Mac desktop app, the browser extension and the Android and iOS apps. See [20. Wallet app with AI chat](20-wallet-app.md).

| File | What it contains |
|---|---|
| `vault.ts` | Password vault (scrypt + AES-256-GCM with Web Crypto) and CLI-compatible encrypted backups. |
| `store.ts` | What the app saves on the device, all secrets encrypted. |
| `node-api.ts` | Node client that signs with the root key on the device. |
| `actions.ts` | Every wallet action as a tool; plans that need a confirmation tap, and `Approvals`. |
| `llm.ts` | AI providers (Anthropic, OpenAI-compatible, Gemini). |
| `agent.ts` | The AI chat loop: it can only propose plans. |
| `miner.ts` | Automatic mining with the person's AI through the hub. |
| `qr.ts`, `main.ts` | QR codes and the screens. |

## `apps`: app projects

| Folder | What it contains |
|---|---|
| `desktop/` | Tauri desktop app shared by Windows and Mac (`src-tauri/`), with the Windows installer settings in `desktop/windows/` and the Mac app settings in `desktop/mac/`. |
| `extension/` | Manifest V3 browser extension (side panel in Chrome, Edge, Brave; sidebar in Firefox). |
| `android/` | Android Studio project: a Java WebView shell with no libraries. |
| `ios/` | XcodeGen project: a SwiftUI and WKWebView shell with no libraries. |

`npm run build:apps` copies the built wallet into each (the copies are not committed).

## `src/web`: browser code

| File | What it contains |
|---|---|
| `mine.ts` | The `/mine` page logic: creates or imports a 24-word wallet in the browser, encrypts it with the user's password, joins the hub, authorises the hub's mining key with the browser's root key, claims the faucet, shows the puzzle, sends answers, and offers send, stake, delegate, team and validator actions. Bundled by esbuild to `src/node/public/mine.js`. |
| `vault.ts` | Seals the browser wallet's secret with the user's password (PBKDF2-SHA256 and AES-256-GCM, WebCrypto) and opens it again. Bundled into `mine.js`. See [How the browser keeps the secret](10-wallets-and-clients.md#how-the-browser-keeps-the-secret-srcwebvaultts). |
| `qr.ts` | QR code generator for payment links, bundled to `src/node/public/qr.js`. |

## `src/tools`: operator tools

| File | What it contains |
|---|---|
| `node-keys.ts` | `status` shows how the node's keys are protected; `export <file>` writes a plain backup for offline storage. |
| `verify-proofs.ts` | Checks every Dovetail proof in a saved chain again, before a switch to a new version. |
| `storage-miner.ts` | Keeps an account's share of the history store and sends storage proofs. |
| `private.ts` | Deposit to and withdraw from a private pool, make a viewing key, open a sealed note. |
| `traffic-bots.ts` | Optional load generator: five bots send random transfers every day and three 60-second bursts with 100 helper accounts. Uses the node's admin token to skip the per-IP limit. Reports go to `data/bots/`. |

## `bin`: command entry points

| File | Command | Runs |
|---|---|---|
| `cogito.mjs` | `cogito-wallet`, `cogito` | `src/wallet/cli.ts` through `tsx` |
| `cogito-mcp.mjs` | `cogito-mcp` | `src/wallet/mcp.ts` through `tsx` |

## `test`

44 test files run by `npm test` (`tsx --test test/*.test.ts`); `helpers.ts` holds helpers they share. Each suite is described in [Testing and CI](15-testing-and-ci.md).

## `website`: the React home page

A separate npm project (React 19, Vite, Tailwind CSS v4). `npm run build` inside `website/` produces `website/dist/`, which the node serves at `/` (unless `COGITO_NEW_SITE=0`). `website/server.ts` is an optional stand-alone Express server that proxies `/api/*` to a node, for hosting the site elsewhere. See [Website and explorer](14-website-and-explorer.md).

## `scripts`

| Path | What it does |
|---|---|
| `windows/setup.ps1` | One-command installer for the **main testnet node** on a Windows server: Node.js, Git, cloudflared, code in `%USERPROFILE%\cogito`, data in `%USERPROFILE%\cogito-data`, a scheduled task, no sleep on mains power, optional permanent Cloudflare tunnel. |
| `windows/start.ps1` | The supervisor started by the scheduled task: runs the node on port 7777 and the tunnel, restarts them within about 10 s, writes logs, starts traffic bots when switched on. |
| `windows/status.ps1`, `windows/stop.ps1` | Show status and public address; stop the node, tunnel and remote mining. |
| `windows/remote-mining.ps1` | Starts the local MCP wallet in HTTP mode on port 8787 behind a temporary Cloudflare tunnel, and saves the connector URL. |
| `validator/setup.sh` | Installer for a **testnet validator node** (follower) on macOS (launchd) or Linux (systemd user service), port 7787. |
| `validator/setup-windows.ps1`, `validator/run-windows.ps1` | The same for Windows: scheduled task, keep-awake, restart loop. |
| `validator/cogita-validator-windows.cmd` | Double-click launcher served by the node at `/downloads/cogita-validator-windows.cmd`; downloads and runs `setup-windows.ps1`. |
| `roadmap-html.mjs` | Regenerates the lists in `roadmap.html` from `docs/ROADMAP.md`. |
| `whitepaper-pdf.cjs` | Renders `docs/WHITEPAPER.md` to `docs/Cogita-Whitepaper.pdf` (needs pandoc and Playwright). |

## Root files

| File | Purpose |
|---|---|
| `package.json` | Version, dependencies, scripts (`node`, `wallet`, `mcp`, `test`, `typecheck`, `connect`, `build:roadmap`, `build:web`) and binaries |
| `tsconfig.json` | TypeScript settings (type-check only; code runs through `tsx`) |
| `Dockerfile`, `.dockerignore` | Container image (`node:22-alpine`, port 7777, data volume `/app/data`) |
| `server.json` | MCP registry entry `io.github.COGITOBLOCKS/cogita-chain` for the hosted connector |
| `Backup Node Keys.cmd` | Exports the Windows server's node keys to a file for offline backup |
| `Start Remote Mining.cmd` | Runs `scripts/windows/remote-mining.ps1` |
| `Start Traffic Bots.cmd`, `Stop Traffic Bots.cmd`, `Run Stress Test Now.cmd` | Switch the traffic bots on or off, or run one burst now |
| `README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE` | Project front page, release notes, contribution rules, vulnerability reporting, MIT licence |
| `CogitaCog.md` | The project's build journal |

## Files a running node creates (not in git)

The node writes everything into its data folder (`COGITO_DATA`, default `./data`; ignored by git):

| File | Written by | Contents | Secret? |
|---|---|---|---|
| `genesis.json` | first validator start, or downloaded by a follower | The genesis document | No |
| `blocks.jsonl` | every block | One block per line, append-only; replayed at start-up | No |
| `blocks.cog` | every block | The same chain in packed form, in place of `blocks.jsonl`, once you run `compact-chain.ts` | No |
| `blocks.slim`, `signatures/` | every block | The same chain with its signatures apart, once you run `compact-chain.ts --slim` | No |
| `archive.txt` | `cogito archive set` | The bucket that older signature files move to | No |
| `keys.protected.json` | validator | Validator and faucet seeds, encrypted (DPAPI or password) | **Yes** |
| `keys.json` | validator without protection, or a restored backup | The same seeds in plain JSON | **Yes** |
| `admin-token` | every node | Operator token sent as `x-cogito-admin` to skip the per-IP transaction limit | **Yes** |
| `hub.json` | validator | Hub users: hosted mining-only keys and tokens, pending commits | **Yes** (mining keys only) |
| `validator-node-key.json` | follower | The node's own mining-role key used for heartbeats | **Yes** (cannot move coins) |
| `validator-node-key.txt` | follower | Public key of that key, to paste into `cogito-wallet validator link` | No |
| `bots/` | traffic bots | Logs and burst reports | Bot keys only |
