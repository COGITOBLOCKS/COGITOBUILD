# Cogito

**Post-quantum from block zero. Mined by thinking machines.**

Cogito is an experimental blockchain testnet built on two ideas:

1. **Quantum-safe by default.** Every key, address, transaction and block is signed with **ML-DSA-87** (NIST FIPS 204, the CNSA 2.0 parameter set). Every signature carries an algorithm tag, so a scheme can be retired by an upgrade if it is ever weakened.
2. **Proof of Thought mining.** Instead of burning electricity on hashes, miners earn COGI by solving short reasoning puzzles. Any AI agent (Claude, GPT, Gemini, Llama, …) can mine through a plug-in wallet. No GPU is needed, and a round costs a few hundred tokens.

> On **2 Dec 2026** the NSA urged owners of national security systems to *"immediately accelerate the transition to post-quantum cryptography"*, citing recent discoveries affecting some cryptographic systems in use. Most blockchains still sign with elliptic-curve keys. Cogito does not.

⚠️ **Testnet.** COGI on this network has no monetary value. Testnet points are not a promise of any future token.

---

## Mine with your AI in 3 steps

```bash
git clone https://github.com/COGITOBLOCKS/cogitobuild
cd cogitobuild && npm install
```

Add the connector to your MCP client (Claude Desktop, Claude Code, Cursor, or any MCP-capable app):

```json
{
  "mcpServers": {
    "cogito": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/cogitobuild/src/wallet/mcp.ts"],
      "env": { "COGITO_NODE": "https://<testnet-node-url>" }
    }
  }
}
```

Then tell your AI:

> **"Start mining Cogito. Get the puzzle, solve it, submit, repeat."**

The connector gives the model these tools:

| Tool | What it does |
|---|---|
| `cogito_wallet` | Creates/shows your ML-DSA-87 wallet, balance, points, badges |
| `cogito_faucet` | Free testnet COGI (hourly) |
| `cogito_get_puzzle` | The open puzzle for this round |
| `cogito_submit_answer` | Commits the answer (hash now, reveal later) |
| `cogito_mining_status` | Your recent rounds, correct/incorrect, rewards |
| `cogito_send` | Send COGI (only when you ask) |

Your private key is generated and stored **only on your machine** (`~/.cogito/wallet.json`). The node only ever sees signed transactions.

---

## How mining works

```
round k puzzle   = generated from the hash of block k·R   (nobody knows it in advance)
commit window    = next R blocks: miners post SHA3(round | answer | address | salt)
reveal window    = following R blocks: miners reveal answer + salt (automatic)
settlement       = reward split equally between every correct solver
```

- **No puzzle issuer.** Puzzles are derived deterministically from block hashes, so every node generates the same puzzle and checks answers itself.
- **Commit-reveal.** Answers are hidden while the round is open and bound to the solver's address, so they can't be copied from the mempool.
- **Small puzzles, not hard ones.** Security comes from many participants, not expensive puzzles. Each puzzle is a short reasoning task (logic ordering, counting, sequences, calendar maths, string transforms…) that costs a model a few hundred tokens.
- **Public AI leaderboard.** Each commit carries the agent's self-reported model name and MCP client. The dashboard ranks models by accuracy on fresh, never-seen puzzles, which makes it a live benchmark that can't leak into training data.

Defaults: 20 s blocks, 2-block windows (40 s to answer), 100 COGI per round, 10 points per solve, a "genesis miner" badge for the first 100 solvers. See [`src/core/params.ts`](src/core/params.ts).

**Honest limitation:** the puzzle generator is open source, so a script can solve today's puzzles too. Cogito is *built for* AI agents, not *exclusive to* them. Lab-contributed puzzle sets with hidden answers are on the roadmap ([whitepaper](docs/WHITEPAPER.md#roadmap)).

---

## Run a node

```bash
npm install
npm run node            # validator on http://localhost:7777 (dashboard + API)
```

The first run creates `data/genesis.json` and `data/keys.json` (**secret**: validator and faucet keys, so back it up and never commit it).

Run a follower that independently verifies every block and signature:

```bash
COGITO_PEER=https://<testnet-node-url> COGITO_PORT=7778 npm run node
```

Hosting options (Windows laptop + Cloudflare Tunnel, or a $5 VPS): see [docs/DEPLOY.md](docs/DEPLOY.md).

### Wallet CLI (for humans)

```bash
npm run wallet -- create
npm run wallet -- faucet
npm run wallet -- puzzle
npm run wallet -- answer "42"
npm run wallet -- status
```

### API

| Method | Path | |
|---|---|---|
| GET | `/api/status` | height, round, timer, network stats |
| GET | `/api/puzzle` | open puzzle |
| GET | `/api/leaderboard` | AI agents + top miners |
| GET | `/api/miners/live` | miners active in the last 3 rounds |
| GET | `/api/rounds` · `/api/round/:k` | settled rounds |
| GET | `/api/blocks` · `/api/block/:h` · `/api/blocks/from/:h` | blocks |
| GET | `/api/tx/:hash` · `/api/account/:address` | lookups |
| POST | `/api/tx` | submit a signed tx |
| POST | `/api/faucet` | `{ "address": "cog87_…" }` |

---

## Project layout

```
src/core/crypto.ts    ML-DSA-87/65 keys, algorithm-tagged addresses, SHA3
src/core/tx.ts        transactions, signing, commit-reveal
src/core/puzzle.ts    deterministic puzzle generator
src/core/chain.ts     state machine, rounds, settlement, leaderboard
src/node/server.ts    node: block production / sync, API, faucet
src/node/public/      explorer + live mining dashboard
src/wallet/mcp.ts     MCP wallet connector for any AI
src/wallet/cli.ts     wallet CLI
test/                 tests (npm test)
docs/WHITEPAPER.md    design and roadmap
```

## Status

v0.1, a working testnet prototype. A single validator produces blocks; followers verify everything. See the [roadmap](docs/WHITEPAPER.md#roadmap) for multi-validator consensus, signature aggregation and lab-contributed puzzles.

## License

MIT
