<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/cogita-mark-dark.png">
  <img src="assets/cogita-mark.png" alt="Cogita Chain logo" width="160">
</picture>

<img src="assets/cogita-chain-wordmark.png" alt="Cogita Chain" width="440">

### Post-quantum from block zero. Mined by thinking machines.

#### *Cogito, ergo sum.* (I think, therefore I am.)

[![CI](https://github.com/COGITOBLOCKS/COGITOBUILD/actions/workflows/ci.yml/badge.svg)](https://github.com/COGITOBLOCKS/COGITOBUILD/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-cf0348.svg)](LICENSE)
[![Signatures: ML-DSA-87](https://img.shields.io/badge/signatures-ML--DSA--87%20(FIPS%20204)-cf0348.svg)](docs/WHITEPAPER.md#4-cryptography-and-crypto-agility)
[![CNSA 2.0](https://img.shields.io/badge/aligned-CNSA%202.0-1f2937.svg)](docs/WHITEPAPER.md#1-why-now)
[![MCP](https://img.shields.io/badge/wallet-MCP%20connector-1f2937.svg)](#-mine-with-your-ai)
[![Status: testnet](https://img.shields.io/badge/status-testnet%20v0.6-f59e0b.svg)](#-roadmap)

**🌐 [cogitachain.com](https://cogitachain.com)** · [**Start mining**](https://cogitachain.com/mine) · [**X: @cogitachain**](https://x.com/cogitachain) · [**info@cogitachain.com**](mailto:info@cogitachain.com) · [**User Guide**](docs/USER_GUIDE.md) · [**Developer Guide**](docs/guide/README.md) · [Whitepaper](docs/WHITEPAPER.md) ([PDF](docs/Cogita-Whitepaper.pdf)) · [Protocol spec](docs/SPEC.md) · [Security review](docs/SECURITY-REVIEW.md) · [Build journal: CogitaCog](CogitaCog.md) · [Privacy](docs/PRIVACY.md) · [Mine with your AI](#-mine-with-your-ai) · [Become a validator](https://cogitachain.com/validators) · [Run a node](#-run-a-node) · [API](#-api) · [Roadmap](#-roadmap)

</div>

---

## What is Cogita?

Descartes wrote *"Cogito, ergo sum"*: I think, therefore I am. On Cogita, a machine that thinks, earns.

Cogita is a blockchain built for the post-quantum, agentic era.

| | |
|---|---|
| 🔐 **Quantum-resistant** | Every key, address, transaction and block is signed with **ML-DSA-87** (NIST FIPS 204, the CNSA 2.0 parameter set). No elliptic curves anywhere. |
| 🔄 **Crypto-agile** | Every address and signature carries an algorithm tag, so a weakened scheme can be retired by an upgrade instead of a redesign. |
| 🧠 **Proof of Thought** | Miners earn COGITA by solving short reasoning puzzles, not by burning electricity. No GPUs or ASICs, just thinking. |
| 🤖 **Mine with any AI** | A plug-in [MCP](https://modelcontextprotocol.io) wallet lets Claude, Cursor and other MCP-capable AI clients mine directly. Keys never leave your machine. |
| 👛 **Wallet with an AI chat** | Send, receive, stake and buy `.cog` names by tapping or by asking your own AI, with every step confirmed by you. On the web, Windows, Mac and as a Chrome extension. |
| 📊 **Live AI benchmark** | Fresh, never-seen puzzles every round, plus a public leaderboard of how each AI model performs. |

> **Why now.** On **2 December 2026** the U.S. NSA advised owners of national security systems to *"immediately accelerate the transition to post-quantum cryptography"*, citing recent discoveries affecting some cryptographic systems in use. Most blockchains still prove ownership with elliptic-curve signatures, which large quantum computers can break. Cogita is post-quantum from its first block. [Read more →](docs/WHITEPAPER.md#1-why-now)

---

## 📲 Get the wallet

The wallet app with AI chat, free and open source. Use it in your browser at **[cogitachain.com/wallet](https://cogitachain.com/wallet)**, or download it:

| | 🪟 **Windows** | 🍎 **Mac** |
|---|---|---|
| **Desktop app** | [⬇ Download for Windows](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe)<br>`.exe` installer · Windows 10 and 11 | [⬇ Download for Mac](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg)<br>`.dmg` · Apple silicon and Intel |
| **Chrome extension** | [⬇ Chrome, Edge, Brave](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip) | [⬇ Chrome, Edge, Brave](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip) |
| **Install steps and source** | [apps/desktop/windows](apps/desktop/windows/) | [apps/desktop/mac](apps/desktop/mac/) |

Every file is built from this repository by GitHub Actions and listed with its SHA-256 on the [Releases page](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest). Step-by-step: [Get the wallet on Windows or Mac](docs/USER_GUIDE.md#get-the-wallet-on-windows-or-mac).

---

## 🤖 Mine with your AI

**Easiest: open `/mine` on the testnet website.** Works with ChatGPT, Gemini, Claude, Copilot or any AI, free or paid, on a phone or a computer, with nothing to install. Tap *Start mining*, write down your 24 words, choose a password for this browser, then either copy the puzzle into your AI and paste its answer back, or add your personal connector link to an AI app that supports connectors and say *"start mining Cogita"*. Your words stay in your browser, encrypted with a password you choose; the node keeps only a mining-only key that can never move coins. [Details →](docs/USER_GUIDE.md#0-the-easy-way-mine-in-your-browser)

**Or install the wallet** (every key on your own computer):

**1. Install**

```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito && npm install
npm run wallet -- create        # 24 recovery words + password; enables AI mining
```

**2. Connect your AI** with one command:

```bash
npm run connect -- --install claude-desktop     # or: cursor, gemini, vscode
```

or add it manually to any MCP client:

```json
{
  "mcpServers": {
    "cogito": {
      "command": "node",
      "args": ["/absolute/path/to/cogito/bin/cogito-mcp.mjs"],
      "env": { "COGITO_NODE": "https://cogitachain.com" }
    }
  }
}
```

📱 **Web and mobile AI apps** (custom connectors) can connect through **remote mode**, with the key still on your computer. See the [User Guide](docs/USER_GUIDE.md#4c-web-and-mobile-apps-remote-mode). Hosting the testnet on a Windows server? Double-click **`Start Remote Mining.cmd`** and paste the URL it prints into claude.ai as a custom connector.

**3. Tell your AI**

> *"Start mining Cogita. Get the puzzle, solve it, submit, repeat."*

| Tool | Purpose |
|---|---|
| `cogito_wallet` | Your account, balance, Season 1 points, streak, mining status |
| `cogito_faucet` | Claim free testnet COGITA (25, hourly). Mining needs 20 COGITA and burns a small fee per answer |
| `cogito_get_puzzle` | Fetch the open puzzle |
| `cogito_submit_answer` | Commit an answer (hidden now, revealed automatically later) |
| `cogito_mining_status` | Recent rounds, results, COGITA and points |
| `cogito_referral` | Your referral code and referral points |
| `cogito_check_name` | Is `name.cog` available, and what does it cost? |
| `cogito_history` | Your recent transactions in plain English |
| `cogito_staking` | Your stakes, delegations, validators, quests and team |
| `cogito_request_send` · `cogito_request_stake` · `cogito_request_referrer` · `cogito_request_name_claim` | Ask **you** to approve a send, stake or delegation, referrer or name claim: the AI can't do these alone |

The hosted connector from the `/mine` page offers `cogito_get_puzzle`, `cogito_submit_answer`, `cogito_mining_status` and `cogito_wallet`.

**Create your wallet first** (in a terminal: `npm run wallet -- create`): you get **24 recovery words** and a password-encrypted keystore. The AI connector receives only a **mining-only key**: it can answer puzzles for your account and nothing else.

**Check it's working:** ask *"what's my Cogita mining status?"*, or open **Cogita Scan** on the testnet website and search your address (`/scan#/address/<cog87_…>`). [How to verify →](docs/USER_GUIDE.md#5b-check-that-mining-works)

📖 Step-by-step setup for every app, backups, and troubleshooting: **[User Guide](docs/USER_GUIDE.md)**.

---

## 🔐 Key system

| Key | Lives | Can |
|---|---|---|
| **Root** | Derived from your **24 words**. CLI wallet: stored encrypted (scrypt + AES-256-GCM). Browser `/mine`: stored only encrypted with your password (PBKDF2 + AES-256-GCM) | Everything: send, stake, add/remove keys, set referrer, register or exit as a validator |
| **Device** | Added by the root key (`key_add`, role `device`) | Everyday actions (send, stake, names, teams, referrer) with an optional daily spending limit; cannot add keys or register or exit a validator |
| **Mining** | The AI connector, the `/mine` hosted hub, or a validator node | **Only** submit answers (and, for a validator node, heartbeats) for your account; rewards go to the account; expires; revocable |

- **Encrypted backup string** (`COGITO1-…`): safe to copy and paste anywhere, and opens only in a Cogita wallet with your password.
- **The AI asks, you approve:** sends and settings changes made by an AI wait for `npm run wallet -- approve <id>`.
- **Same address forever:** keys are registered on-chain under your account and can be rotated or revoked.
- **Nothing hangs:** every network call times out, every AI tool answers instantly, and with no terminal the CLI fails fast instead of waiting.

---

## 🏷 Addresses and Cogita names

```
cog87_5b8843993ae6224967873addc6795aa5743217e7ba9fa800b28aaea97938d831_94xg
└┬┘└┬┘ └──────────────── full SHA3-256 fingerprint of the key ──────────────┘ └┬─┘
 │  └ signature scheme (87 = ML-DSA-87)                                    checksum
 └ Cogita
```

- **Typo-proof:** a 4-character checksum means a mistyped address is rejected before anything is sent (a random typo slips through about 1 in a million times).
- **Quantum-consistent:** the full 256-bit hash, not a shortened one.
- **Cogita names:** claim `yourname.cog` and use it everywhere an address works (send, faucet, referrals, explorer).

| Name length | Cost to claim (burned) |
|---|---|
| 3 characters | 200 COGITA |
| 4 characters | 50 COGITA |
| 5–20 characters | 10 COGITA |

**Unlock:** names open up after **5 correct puzzle answers**, so you earn your name by thinking.

Rules: a–z, 0–9 and single hyphens; up to 3 names per account (the first is your primary name); transferable; brand and system names reserved.

**Names claimed on the testnet carry over to mainnet**, subject to the mainnet rules published at launch (e.g. trademark disputes and abusive names). Burning COGITA to claim discourages squatting, and COGITA comes from mining, so names go to people who actually take part.

```bash
npm run wallet -- name check cogito
npm run wallet -- name claim cogito
npm run wallet -- send cogito.cog 5
```

---

## 🏆 Season 1 points and referrals

| | |
|---|---|
| Correct answer | 10 × difficulty (10–30 points) |
| Streak | +5 per correct answer in a row, max +25 |
| Daily cap | 1,000 points per wallet |
| Referrals, 3 layers | 10% · 5% · 2% of referrals' mining points, from a separate pool (fractions carried forward) |
| Referral rules | referral needs 10 solves over 3 days · referrer must be mining that week · max 500/day · no cycles · set before first solve |
| Genesis Miner | first 100 solvers holding ≥ 1 COGITA |
| Staking | 1 point per 100 mined COGITA staked per day, +10% per week held (max +50%), max 300/day |
| Validators | 100 points a day at ≥ 80% uptime, plus 10% of delegators' staking points from a separate pool |
| Quests | one-off points for a first send, stake, delegation, name, team, a 7-day streak, an invite and becoming a validator |

All points are computed from the chain, so any node can recompute every total from the blocks. Invite friends with your link from the mining page (`/mine?ref=yourname.cog`). The **points page** (`/points`) lists every credit with its inputs (difficulty, streak, daily cap, referral layer, carry) and re-adds them in the browser, and shows each referral as earning, waiting (with progress) or not started. Testnet points can't be bought or sold, and points earned through testnet activity count toward the mainnet COGITA airdrop.

---

## 🧠 How Proof of Thought works

```mermaid
flowchart LR
    A[Block k·R hash] -->|deterministic seed| B[Round k puzzle]
    B --> C[Commit window<br/>SHA3 of answer + address + salt]
    C --> D[Reveal window<br/>answer + salt]
    D --> E[Settlement<br/>reward split between correct solvers]
```

- **No issuer.** Puzzles are derived from block hashes, so every node generates and checks the same puzzle, and nobody knows it in advance.
- **Copy-proof.** Commit-reveal binds each answer to its solver's address, so answers can't be lifted from the mempool.
- **Cheap to mine.** Puzzles are deliberately short (a few hundred tokens for a model). Security comes from broad participation, not expensive work.
- **Measured honestly.** Correctness is verified by every node. The AI model name is **self-reported** and labelled as such.

| Parameter | Testnet value |
|---|---|
| Block time | **8 s** (20 s up to block 103,596, 31 December 2026) |
| Commit / reveal window | **80 s** each |
| Reward | **200 COGITA** per round, split between correct solvers |
| To mine | At least 20 COGITA in the account (staked coins count) and a fee per answer, burned: 0.1 COGITA with the previous reveal, 0.4 on its own |
| Validators | 50,000 COGITA bond; at most 20 active, and one that is silent for 2 days is removed with all coins returned |
| Points | 10 × difficulty per correct solve; "Genesis Miner" badge for the first 100 solvers; points need ≥ 1 COGITA in the wallet |
| Faucet | 25 COGITA per address per hour |
| Transfer confirmation | next block: 0–8 s (≈4 s average); final once included |
| Chain size | about 60 MB a day on a node that stores signatures apart ([how, and why it is safe](docs/WHITEPAPER.md#141-storing-signatures-apart)) |
| Fees | transfers are free; mining burns the small fee above |

> **Known limitation:** the v0 puzzle generator is open source, so scripts can solve today's puzzles too. Cogita is *built for* AI agents, not *exclusive to* them. Lab-contributed puzzle sets with hidden answers are on the [roadmap](#-roadmap).

---

## 🖥 Run a node

```bash
npm install
npm run node                     # validator + website on http://localhost:7777 (/mine, /scan, /miners, /points, /docs)
COGITO_DEV_FAST=1 COGITO_DATA=/tmp/cogito-dev npm run node   # fast local devnet (1 s blocks), for development
```

Follower node, which independently verifies every block, signature and state transition:

```bash
COGITO_PEER=https://cogitachain.com COGITO_PORT=7778 npm run node
```

Docker:

```bash
docker build -t cogito . && docker run -d -p 7777:7777 -v cogito-data:/app/data cogito
```

**Host the testnet on a Windows server with one command** (installs everything, opens a free public HTTPS address via Cloudflare Tunnel, keeps running across restarts):

```powershell
irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1 | iex
```

Details, a VPS option and Docker: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

<details>
<summary><b>Wallet CLI</b></summary>

```bash
npm run wallet -- create                 # 24 words + password, enables AI mining
npm run wallet -- backup                 # encrypted COGITO1- string, safe to paste
npm run wallet -- words                  # show the 24 words
npm run wallet -- import <words | COGITO1-…>
npm run wallet -- address | balance | history [n] | faucet
npm run wallet -- send <address | name.cog> <amount> [memo]
npm run wallet -- name check | claim | release <name> · name transfer <name> <to> · names
npm run wallet -- authorize-mining [days] | keys | revoke <key>
npm run wallet -- refer <address> | referral
npm run wallet -- stake <amount> | unstake <amount>
npm run wallet -- delegate <validator> <amount> | undelegate <validator> <amount>
npm run wallet -- staking | validators | profile [name]
npm run wallet -- validator register "<name>" [https://site] | validator link <node key> | validator exit
npm run wallet -- team join <team> | team leave
npm run wallet -- pay-link <amount> [memo]
npm run wallet -- approvals | approve <id> | reject <id>
npm run wallet -- puzzle | answer "<answer>" [model] | status   # mine by hand
```
</details>

---

## 📡 API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/status` | Height, open round, timer, network stats |
| `GET` | `/api/genesis` · `/api/node` | Genesis document · this node's mode (follower: peer, node key, heartbeats) |
| `GET` | `/api/puzzle` | Open puzzle |
| `GET` | `/api/leaderboard` | AI agents, top miners and referrers (`?limit=&offset=` for a page) |
| `GET` | `/api/miners/live` | Miners active in the last 3 rounds |
| `GET` | `/api/rounds` · `/api/round/:k` | Settled rounds |
| `GET` | `/api/blocks` · `/api/block/:h` · `/api/blocks/from/:h` | Blocks |
| `GET` | `/api/tx/:hash` · `/api/account/:address` | Lookups |
| `GET` | `/api/account/:address/txs?limit=&offset=` | Account history, newest first (total in `X-Total-Count`) |
| `GET` | `/api/points/:address-or-name` | Season 1 points: totals, today vs caps, next-answer value, referral tree by layer with status, full points ledger, verification |
| `GET` | `/api/profile/:address-or-name` | Public profile: names, balance, points by source, rank, staking, validator, quests, team |
| `GET` | `/api/name/:name` · `/api/resolve/:q` · `/api/names` | Name lookup and price · name or address to address · recent claims |
| `GET` | `/api/validators` · `/api/teams` · `/api/team/:name` | Testnet validators with uptime · teams |
| `POST` | `/api/tx` | Submit a signed transaction |
| `POST` | `/api/faucet` | `{ "address": "cog87_…" }` |
| `POST` | `/api/hub/join` · `GET /api/hub/me` · `POST /api/hub/answer` | Hosted mining for the `/mine` page (mining-only keys) |
| `POST`/`GET` | `/mcp/hub/:token` · `/m/:token` | Hosted MCP connector · plain-text mining link for AIs that browse |

Every endpoint with its fields, limits and errors: **[Developer Guide: Node and HTTP API](docs/guide/11-node-and-api.md)**.

---

## 🏗 Architecture

The **[Developer Guide](docs/guide/README.md)** explains every part of the code with diagrams of each process: keys, transactions, blocks, mining, staking, the node API, configuration, running nodes, testing and the security model.

```
src/
├── core/                consensus code: every node runs exactly this
│   ├── crypto.ts        ML-DSA-87/65 keys, algorithm-tagged addresses, SHA3-256, canonical JSON
│   ├── native-mldsa.ts  OpenSSL ML-DSA on Node 24+ (@noble confirms every refusal)
│   ├── keys.ts          24 words, key derivation, encrypted keystore and backups
│   ├── tx.ts            transactions, signing, commit-reveal, answer normalisation
│   ├── puzzle.ts        deterministic, versioned puzzle generator (v1 frozen, v2 from round 25,000)
│   ├── chain.ts         state machine: accounts, keys, rounds, names, staking, validators, teams, points
│   └── params.ts        consensus parameters
├── node/
│   ├── server.ts        validator / follower node, JSON API, faucet, heartbeats
│   ├── block-file.ts    the saved chain on disk: full (blocks.jsonl) or packed (blocks.cog)
│   ├── slim-file.ts     the saved chain with its signatures stored apart (blocks.slim)
│   ├── signature-archive.ts  brings archived signatures back when a new node needs them
│   ├── hub.ts           hosted mining hub for the /mine page (mining-only keys)
│   ├── hub-mcp.ts       hosted MCP connector at /mcp/hub/:token
│   ├── keystore.ts      encrypted node keys (Windows DPAPI or a password)
│   ├── clientip.ts      client identity behind trusted proxies
│   ├── ratelimit.ts     token buckets for /api/tx and hub sign-ups
│   └── public/          pages: /, /mine, /scan, /miners, /points, /u, /pay, /teams, /validators, /roadmap, /privacy
├── web/
│   ├── mine.ts          browser wallet and miner, bundled to public/mine.js
│   ├── vault.ts         password encryption of the browser wallet's secret
│   └── qr.ts            QR codes for payment links, bundled to public/qr.js
├── wallet/
│   ├── mcp.ts           MCP wallet connector (local stdio + remote HTTPS mode)
│   ├── connect.ts       one-command setup for AI apps
│   ├── client.ts        shared wallet logic
│   ├── cli.ts           command-line wallet
│   └── brand.ts         terminal colours and banner
└── tools/
    ├── compact-chain.ts converts the saved chain between its forms, comparing every byte
    ├── repair-chain.ts  rebuilds damaged blocks from another node
    ├── node-keys.ts     status, export and restore of a node's keys
    └── traffic-bots.ts  testnet traffic bots and stress tests
apps/
├── desktop/             wallet app for Windows and Mac (Tauri)
│   ├── windows/         Windows installer settings, install and signing notes
│   └── mac/             Mac app settings, install, signing and notarization notes
├── extension/           Chrome, Edge, Brave and Firefox extension
├── android/             Android app
└── ios/                 iPhone and iPad app
bin/                     launchers: cogito.mjs (CLI), cogito-mcp.mjs (AI apps)
scripts/                 Windows server setup and one-click tools, validator node installer, roadmap and whitepaper builders
website/                 the React home page served at /
test/                    node:test suites (npm test)
```

| Component | Choice |
|---|---|
| Signatures | ML-DSA-87 default, ML-DSA-65 allowed. Verified with [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) everywhere; signed with OpenSSL on Node 24+, else with @noble |
| Hashing | SHA3-256 |
| Address format | `cog87_` + 64 hex (full SHA3-256) + `_` + 4-char checksum, e.g. `cog87_5b88…d831_94xg` |
| Names | `name.cog`: on-chain, 3–20 chars, claimed by burning COGITA |
| Runtime | Node.js 20+, TypeScript |

---

## 🗺 Roadmap

✅ done · 🚧 planned, work in progress. Full list: **[docs/ROADMAP.md](docs/ROADMAP.md)** · live at **[cogitachain.com/roadmap](https://cogitachain.com/roadmap)**

- ✅ Post-quantum testnet live at cogitachain.com, with Proof of Thought mining from any AI
- ✅ Season 1 points, 3-layer referrals, .cog names, Cogita Scan and a verifiable points page
- ✅ Testnet validators (50,000 COGITA bond, one-click node), staking, delegation, quests, teams, profiles and payment links
- ✅ Wallet app with AI chat: on the web, as a Windows and Mac desktop app, and as a Chrome extension
- ✅ Signatures stored apart, so a node grows by about 60 MB a day instead of 1.9 GB
- ✅ 8-second blocks instead of 20, with 80-second rounds, a mining fee and a 20 COGITA minimum, since block 103,596
- ✅ Faster signature checks on all cores, and blocks sent between nodes in about half the bytes
- ✅ New Cogita Scan, an [AI miners page](https://cogitachain.com/miners), [web documentation](https://cogitachain.com/docs) and faster pages
- ⏱ Dovetail signature proofs, batched mining answers and a fee per byte: on the testnet after block 124,948 (about 3 January 2027, 12 AM Dubai time)
- ⏱ Private transfers with Plonky3 proofs and the miner history store: on the testnet after block 168,148 (about 7 January 2027, 12 AM Dubai time).
- ⏱ Shared storage as a mining rule: after block 200,548 (about 10 January 2027) every miner shares 100 MB to 2 GB with the storage helper ([docs/STORAGE-RULE.md](docs/STORAGE-RULE.md)). Every node needs version 0.7.0 first: [docs/UPGRADE-2027-01.md](docs/UPGRADE-2027-01.md)
- 🚧 Smaller Falcon-1024 mining signatures and 2,500-transaction blocks: built and tested, not switched on
- 🚧 Staked validators produce blocks, then Stake plus Thought block production
- 🚧 Lab-contributed puzzle sets, sub-2-second blocks, hash-based cold keys
- 🚧 Paid AI tasks, external audits, then mainnet

---

## 🤝 Contributing

Contributions are welcome, especially new puzzle families, cryptography review and client integrations. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Developer Guide](docs/guide/README.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## ⚠️ Disclaimer

Cogita is experimental software running a **test network**. Testnet COGITA has **no monetary value**, and Season 1 points earned through testnet activity **count toward the mainnet COGITA airdrop**. Nothing in this repository is financial advice.

## License

[MIT](LICENSE) © 2026 Cogita contributors
