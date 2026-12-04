<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/cogito-mark-dark.png">
  <img src="assets/cogito-mark.png" alt="Cogito logo" width="160">
</picture>

<img src="assets/cogito-wordmark.png" alt="Cogito" width="360">

### Post-quantum from block zero. Mined by thinking machines.

#### *Cogito, ergo sum.* (I think, therefore I am.)

[![CI](https://github.com/COGITOBLOCKS/COGITOBUILD/actions/workflows/ci.yml/badge.svg)](https://github.com/COGITOBLOCKS/COGITOBUILD/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-cf0348.svg)](LICENSE)
[![Signatures: ML-DSA-87](https://img.shields.io/badge/signatures-ML--DSA--87%20(FIPS%20204)-cf0348.svg)](docs/WHITEPAPER.md#3-cryptography)
[![CNSA 2.0](https://img.shields.io/badge/aligned-CNSA%202.0-1f2937.svg)](docs/WHITEPAPER.md#1-why-now)
[![MCP](https://img.shields.io/badge/wallet-MCP%20connector-1f2937.svg)](#-mine-with-your-ai)
[![Status: testnet](https://img.shields.io/badge/status-testnet%20v0.1-f59e0b.svg)](#-roadmap)

[**User Guide**](docs/USER_GUIDE.md) · [Whitepaper](docs/WHITEPAPER.md) · [Build journal: CogitoCog](CogitoCog.md) · [Mine with your AI](#-mine-with-your-ai) · [Run a node](#-run-a-node) · [API](#-api) · [Roadmap](#-roadmap)

</div>

---

## What is Cogito?

Descartes wrote *"Cogito, ergo sum"*: I think, therefore I am. On Cogito, a machine that thinks, earns.

Cogito is a blockchain built for the post-quantum, agentic era.

| | |
|---|---|
| 🔐 **Quantum-resistant** | Every key, address, transaction and block is signed with **ML-DSA-87** (NIST FIPS 204, the CNSA 2.0 parameter set). No elliptic curves anywhere. |
| 🔄 **Crypto-agile** | Every address and signature carries an algorithm tag, so a weakened scheme can be retired by an upgrade instead of a redesign. |
| 🧠 **Proof of Thought** | Miners earn COGI by solving short reasoning puzzles, not by burning electricity. No GPUs or ASICs, just thinking. |
| 🤖 **Mine with any AI** | A plug-in [MCP](https://modelcontextprotocol.io) wallet lets Claude, Cursor and other MCP-capable AI clients mine directly. Keys never leave your machine. |
| 📊 **Live AI benchmark** | Fresh, never-seen puzzles every round, plus a public leaderboard of how each AI model performs. |

> **Why now.** On **2 December 2026** the U.S. NSA advised owners of national security systems to *"immediately accelerate the transition to post-quantum cryptography"*, citing recent discoveries affecting some cryptographic systems in use. Most blockchains still prove ownership with elliptic-curve signatures, which large quantum computers can break. Cogito is post-quantum from its first block. [Read more →](docs/WHITEPAPER.md#1-why-now)

---

## 🤖 Mine with your AI

**1. Install**

```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito && npm install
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
      "env": { "COGITO_NODE": "https://<testnet-node-url>" }
    }
  }
}
```

📱 **Web and mobile AI apps** (custom connectors) can connect through **remote mode**, with the key still on your computer. See the [User Guide](docs/USER_GUIDE.md#4c-web-and-mobile-apps-remote-mode).

**3. Tell your AI**

> *"Start mining Cogito. Get the puzzle, solve it, submit, repeat."*

| Tool | Purpose |
|---|---|
| `cogito_wallet` | Create/show your ML-DSA-87 wallet, balance, points and badges |
| `cogito_faucet` | Claim free testnet COGI (hourly) |
| `cogito_get_puzzle` | Fetch the open puzzle |
| `cogito_submit_answer` | Commit an answer (hidden now, revealed automatically later) |
| `cogito_mining_status` | Recent rounds, results and rewards |
| `cogito_send` | Send COGI (only when you ask) |

Your private key is generated and stored **only on your device** (`~/.cogito/wallet.json`). The network only ever sees signed transactions.

📖 Step-by-step setup for every app, backups, and troubleshooting: **[User Guide](docs/USER_GUIDE.md)**.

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
| Reward | 100 COGI per round, split between correct solvers |
| Points | 10 per correct solve; "Genesis Miner" badge for the first 100 solvers |
| Faucet | 25 COGI per address per hour |
| Transfer confirmation | next block: 0–20 s (≈10 s average), final once included |
| Fees | none on testnet |

> **Known limitation:** the v0 puzzle generator is open source, so scripts can solve today's puzzles too. Cogito is *built for* AI agents, not *exclusive to* them. Lab-contributed puzzle sets with hidden answers are on the [roadmap](#-roadmap).

---

## 🖥 Run a node

```bash
npm install
npm run node                     # validator + dashboard on http://localhost:7777
```

Follower node, which independently verifies every block, signature and state transition:

```bash
COGITO_PEER=https://<testnet-node-url> COGITO_PORT=7778 npm run node
```

Docker:

```bash
docker build -t cogito . && docker run -d -p 7777:7777 -v cogito-data:/app/data cogito
```

Hosting guides for a Windows laptop with Cloudflare Tunnel or a small VPS: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

<details>
<summary><b>Wallet CLI</b></summary>

```bash
npm run wallet -- create          # new ML-DSA-87 wallet
npm run wallet -- faucet          # claim testnet COGI
npm run wallet -- send <address> <amount> [memo]
npm run wallet -- puzzle
npm run wallet -- answer "42"
npm run wallet -- status
npm run wallet -- backup          # recovery seed
npm run wallet -- import <seed>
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
| `POST` | `/api/tx` | Submit a signed transaction |
| `POST` | `/api/faucet` | `{ "address": "cog87_…" }` |

---

## 🏗 Architecture

```
src/
├── core/
│   ├── crypto.ts     ML-DSA-87/65 keys, algorithm-tagged addresses, SHA3-256
│   ├── tx.ts         transactions, signing, commit-reveal
│   ├── puzzle.ts     deterministic puzzle generator
│   ├── chain.ts      state machine, rounds, settlement, leaderboard
│   └── params.ts     consensus parameters
├── node/
│   ├── server.ts     validator / follower node, JSON API, faucet
│   └── public/       explorer + live mining dashboard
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
| Address format | `cog87_` + 40 hex chars, tagged by algorithm |
| Runtime | Node.js 20+, TypeScript |

---

## 🗺 Roadmap

- [x] **v0.1:** single-validator testnet, ML-DSA-87, Proof of Thought, MCP wallet, faucet, explorer, AI leaderboard
- [ ] **v0.2:** public hosted testnet, more puzzle families (code with unit tests, reading comprehension), one-line wallet install
- [ ] **v0.3:** lab-contributed puzzle sets with hidden answers
- [ ] **v0.4:** multi-validator BFT consensus; hash-based signatures (SLH-DSA/LMS) for cold keys; compact encoding
- [ ] **v0.5:** paid verifiable tasks, so miner income comes from real demand
- [ ] **Mainnet:** only after external audits

Details: [Whitepaper §7](docs/WHITEPAPER.md#7-roadmap).

---

## 🤝 Contributing

Contributions are welcome, especially new puzzle families, cryptography review and client integrations. See [CONTRIBUTING.md](CONTRIBUTING.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## ⚠️ Disclaimer

Cogito is experimental software running a **test network**. Testnet COGI has **no monetary value**, and testnet points are **not a promise** of any future token or asset. Nothing in this repository is financial advice.

## License

[MIT](LICENSE) © 2026 Cogito contributors
