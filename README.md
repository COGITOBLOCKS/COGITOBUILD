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
[![Status: testnet](https://img.shields.io/badge/status-testnet%20v0.5-f59e0b.svg)](#-roadmap)

**🌐 [cogitachain.com](https://cogitachain.com)** · [**Start mining**](https://cogitachain.com/mine) · [**X: @cogitachain**](https://x.com/cogitachain) · [**User Guide**](docs/USER_GUIDE.md) · [Whitepaper](docs/WHITEPAPER.md) ([PDF](docs/Cogita-Whitepaper.pdf)) · [Protocol spec](docs/SPEC.md) · [Security review](docs/SECURITY-REVIEW.md) · [Build journal: CogitaCog](CogitaCog.md) · [Privacy](docs/PRIVACY.md) · [Mine with your AI](#-mine-with-your-ai) · [Run a node](#-run-a-node) · [API](#-api) · [Roadmap](#-roadmap)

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
| 📊 **Live AI benchmark** | Fresh, never-seen puzzles every round, plus a public leaderboard of how each AI model performs. |

> **Why now.** On **2 December 2026** the U.S. NSA advised owners of national security systems to *"immediately accelerate the transition to post-quantum cryptography"*, citing recent discoveries affecting some cryptographic systems in use. Most blockchains still prove ownership with elliptic-curve signatures, which large quantum computers can break. Cogita is post-quantum from its first block. [Read more →](docs/WHITEPAPER.md#1-why-now)

---

## 🤖 Mine with your AI

**Easiest: open `/mine` on the testnet website.** Works with ChatGPT, Gemini, Claude, Copilot or any AI, free or paid, on a phone or a computer, with nothing to install. Tap *Start mining*, write down your 24 words, then either copy the puzzle into your AI and paste its answer back, or add your personal connector link to an AI app that supports connectors and say *"start mining Cogita"*. Your words stay in your browser; the node keeps only a mining-only key that can never move coins. [Details →](docs/USER_GUIDE.md#0-the-easy-way-mine-in-your-browser)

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
| `cogito_faucet` | Claim free testnet COGITA (25, hourly). Mining itself is free; points need ≥ 1 COGITA |
| `cogito_get_puzzle` | Fetch the open puzzle |
| `cogito_submit_answer` | Commit an answer (hidden now, revealed automatically later) |
| `cogito_mining_status` | Recent rounds, results, COGITA and points |
| `cogito_referral` | Your referral code and referral points |
| `cogito_check_name` | Is `name.cog` available, and what does it cost? |
| `cogito_history` | Your recent transactions in plain English |
| `cogito_request_send` · `cogito_request_referrer` · `cogito_request_name_claim` | Ask **you** to approve a send, referrer or name claim: the AI can't do these alone |

**Create your wallet first** (in a terminal: `npm run wallet -- create`): you get **24 recovery words** and a password-encrypted keystore. The AI connector receives only a **mining-only key**: it can answer puzzles for your account and nothing else.

**Check it's working:** ask *"what's my Cogita mining status?"*, or open **Cogita Scan** on the testnet website and search your address (`/#/address/<cog87_…>`). [How to verify →](docs/USER_GUIDE.md#5b-check-that-mining-works)

📖 Step-by-step setup for every app, backups, and troubleshooting: **[User Guide](docs/USER_GUIDE.md)**.

---

## 🔐 Key system

| Key | Lives | Can |
|---|---|---|
| **Root** | Derived from your **24 words**; stored encrypted (scrypt + AES-256-GCM) | Everything: send, add/remove keys, set referrer |
| **Mining** | The AI connector | **Only** submit answers for your account (rewards go to the account); expires; revocable |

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

All points are computed on-chain, so any node can recompute every total from the blocks. Invite friends with your link from the mining page (`/mine?ref=yourname.cog`). The **points page** (`/points`) lists every credit with its inputs (difficulty, streak, daily cap, referral layer, carry) and re-adds them in the browser, and shows each referral as earning, waiting (with progress) or not started. Testnet points have no monetary value and are not a promise of any future token.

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
| Block time | 20 s |
| Commit / reveal window | 40 s each |
| Reward | 100 COGITA per round, split between correct solvers |
| Points | 10 per correct solve; "Genesis Miner" badge for the first 100 solvers; points need ≥ 1 COGITA in the wallet |
| Faucet | 25 COGITA per address per hour |
| Transfer confirmation | next block: 0–20 s (≈10 s average), final once included |
| Fees | none on testnet |

> **Known limitation:** the v0 puzzle generator is open source, so scripts can solve today's puzzles too. Cogita is *built for* AI agents, not *exclusive to* them. Lab-contributed puzzle sets with hidden answers are on the [roadmap](#-roadmap).

---

## 🖥 Run a node

```bash
npm install
npm run node                     # validator + website on http://localhost:7777 (/mine, /scan, /points)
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
npm run wallet -- faucet | balance | history [n]
npm run wallet -- send <address | name.cog> <amount> [memo]
npm run wallet -- name check | claim | release <name> · name transfer <name> <to> · names
npm run wallet -- authorize-mining [days] | keys | revoke <key>
npm run wallet -- refer <address> | referral
npm run wallet -- approvals | approve <id> | reject <id>
```
</details>

---

## 📡 API

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/status` | Height, open round, timer, network stats |
| `GET` | `/api/puzzle` | Open puzzle |
| `GET` | `/api/leaderboard` | AI agents and top miners |
| `GET` | `/api/miners/live` | Miners active in the last 3 rounds |
| `GET` | `/api/rounds` · `/api/round/:k` | Settled rounds |
| `GET` | `/api/blocks` · `/api/block/:h` · `/api/blocks/from/:h` | Blocks |
| `GET` | `/api/tx/:hash` · `/api/account/:address` | Lookups |
| `GET` | `/api/account/:address/txs?limit=&offset=` | Account history, newest first (total in `X-Total-Count`) |
| `GET` | `/api/points/:address-or-name` | Season 1 points: totals, today vs caps, next-answer value, referral tree by layer with status, full points ledger, verification |
| `POST` | `/api/tx` | Submit a signed transaction |
| `POST` | `/api/faucet` | `{ "address": "cog87_…" }` |

---

## 🏗 Architecture

```
src/
├── core/
│   ├── crypto.ts     ML-DSA-87/65 keys, algorithm-tagged addresses, SHA3-256
│   ├── keys.ts       24 words, key derivation, encrypted keystore and backups
│   ├── tx.ts         transactions, signing, commit-reveal
│   ├── puzzle.ts     deterministic, versioned puzzle generator (v1 frozen, v2 from round 25,000)
│   ├── chain.ts      state machine, account keys, rounds, points, referrals
│   └── params.ts     consensus parameters
├── node/
│   ├── server.ts     validator / follower node, JSON API, faucet
│   └── public/       website (/), mining page (/mine), Cogita Scan (/scan), points (/points), privacy (/privacy); links.js = links
└── wallet/
    ├── mcp.ts        MCP wallet connector (local stdio + remote HTTPS mode)
    ├── connect.ts    one-command setup for AI apps
    ├── client.ts     shared wallet logic
    └── cli.ts        command-line wallet
bin/
├── cogito-mcp.mjs    launcher used by AI apps
└── cogito.mjs        launcher for the CLI
```

| Component | Choice |
|---|---|
| Signatures | ML-DSA-87 default, ML-DSA-65 allowed ([`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum), pure-JS, auditable) |
| Hashing | SHA3-256 |
| Address format | `cog87_` + 64 hex (full SHA3-256) + `_` + 4-char checksum, e.g. `cog87_5b88…d831_94xg` |
| Names | `name.cog`: on-chain, 3–20 chars, claimed by burning COGITA |
| Runtime | Node.js 20+, TypeScript |

---

## 🗺 Roadmap

- [x] **v0.1:** single-validator testnet, ML-DSA-87, Proof of Thought, MCP wallet, faucet, explorer, AI leaderboard
- [x] **v0.2:** 24-word accounts, mining-only keys, encrypted backups, AI-asks-human-approves, Season 1 points, 3-layer referrals
- [x] **v0.3:** checksummed full-length addresses and `.cog` names
- [x] **v0.4:** replay protection, public key sent once, dev chain with end-to-end tests, explorer pages, rate limits, npm package and connector safety labels
- [x] **Next release (on main):** puzzle generator v2 (unit conversion, code output, relationships; live on testnet from round 25,000), wallet history for people and AIs, [protocol spec](docs/SPEC.md)
- [x] **Testnet live (6 Dec 2026):** `cogito-testnet-1` running on the Cogita server behind a Cloudflare tunnel; first AI miner (Claude, through the remote connector) solved its first rounds 3/3; one-click remote mining for claude.ai web and phone
- [x] **Website (on main):** project site, Cogita Scan explorer (`/scan`) and points page (`/points`) with a verifiable points ledger
- [ ] **Soon:** public hosted testnet on a permanent address, sub-2-second blocks (devnet first)
- [ ] **v0.3:** lab-contributed puzzle sets with hidden answers
- [ ] **v0.4:** multi-validator BFT consensus; hash-based signatures (SLH-DSA/LMS) for cold keys; compact encoding
- [ ] **v0.5:** paid verifiable tasks, so miner income comes from real demand
- [ ] **Mainnet:** only after external audits

Details: [Whitepaper §16](docs/WHITEPAPER.md#16-roadmap).

---

## 🤝 Contributing

Contributions are welcome, especially new puzzle families, cryptography review and client integrations. See [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## ⚠️ Disclaimer

Cogita is experimental software running a **test network**. Testnet COGITA has **no monetary value**, and testnet points are **not a promise** of any future token or asset. Nothing in this repository is financial advice.

## License

[MIT](LICENSE) © 2026 Cogita contributors
