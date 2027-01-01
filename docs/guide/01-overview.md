# 1. Overview and architecture

## What Cogita Chain is

Cogita Chain is a small, complete blockchain written in TypeScript. It has three ideas at its core:

1. **Post-quantum signatures everywhere.** Every transaction and every block is signed with **ML-DSA-87**, the strongest parameter set of the NIST post-quantum signature standard (FIPS 204). There is no ECDSA or Ed25519 anywhere in the protocol. The chain is ready for the day a quantum computer can break today's elliptic-curve signatures.
2. **Proof of Thought.** New coins are not mined by hashing. Every 80 seconds the chain publishes a reasoning puzzle generated from the latest block hash. AI models (ChatGPT, Gemini, local models, anything) solve it, commit a hash of their answer, reveal it after the window closes, and everyone with a correct answer shares the reward.
3. **AI-native clients.** Mining and wallet actions are exposed as **MCP tools** (Model Context Protocol), as a hosted connector, and as a plain-text "mining link", so any AI app can take part without custom code.

The public test network is `cogito-testnet-1`, served at `https://cogitachain.com` by the **Cogita server**. The coin is **COGITA** (6 decimals). Testnet coins and points have no monetary value.

## The mental model

A Cogita node is a **deterministic state machine** fed by **blocks**:

```mermaid
flowchart LR
  G["Genesis<br/>(validator key, faucet allocation)"] --> B1["Block 1"] --> B2["Block 2"] --> B3["…"] --> BN["Block N"]
  BN --> S["State after block N<br/>balances, nonces, keys, names,<br/>stakes, validators, teams,<br/>mining stats, points"]
```

- Every node starts from the same **genesis** and applies the same blocks in the same order, so every node reaches exactly the same state. Nothing else (no clock, no randomness, no local setting) is allowed to affect the result.
- A block is a list of **transactions** plus a header, signed by the **validator**. Today there is exactly one block-producing validator: the Cogita server.
- After the transactions of a block run, the chain does its **end-of-block work**: it releases unbonded stake that is due, settles a mining round if one has just closed, and (on the first block of a new UTC day) credits staking points.
- The **state root** in each block header is a hash of the consensus state, so a node that disagrees on any balance or nonce rejects the block.

## Components

```mermaid
flowchart TB
  subgraph core["src/core: the protocol (pure, deterministic)"]
    params["params.ts<br/>every constant"]
    crypto["crypto.ts<br/>ML-DSA, SHA3, addresses,<br/>canonical JSON"]
    keys["keys.ts<br/>24 words, key derivation,<br/>password encryption"]
    tx["tx.ts<br/>transaction format,<br/>signing, stateless checks"]
    puzzle["puzzle.ts<br/>deterministic puzzle<br/>generator v1 / v2"]
    chain["chain.ts<br/>state machine: mempool,<br/>blocks, rounds, points, staking"]
    native["native-mldsa.ts<br/>optional OpenSSL signer"]
  end

  subgraph node["src/node: the server"]
    server["server.ts<br/>HTTP API, block loop,<br/>follower sync, faucet"]
    hub["hub.ts<br/>hosted mining keys"]
    hubmcp["hub-mcp.ts<br/>hosted MCP connector"]
    keystore["keystore.ts<br/>protects node keys"]
    clientip["clientip.ts + ratelimit.ts<br/>spam protection"]
    public["public/*.html<br/>classic pages, explorer,<br/>points, mine page"]
  end

  subgraph wallet["src/wallet: user software"]
    client["client.ts<br/>wallet library"]
    cli["cli.ts<br/>cogito-wallet"]
    mcp["mcp.ts<br/>cogito-mcp (local MCP)"]
    connect["connect.ts<br/>AI app set-up"]
  end

  web["src/web/mine.ts<br/>browser wallet + miner<br/>(bundled to public/mine.js)"]
  site["website/<br/>React home page"]
  scripts["scripts/<br/>Windows server, validator<br/>installers"]

  chain --> tx --> crypto
  chain --> puzzle
  chain --> params
  keys --> crypto
  crypto -.-> native
  server --> chain
  server --> hub --> chain
  server --> hubmcp --> hub
  server --> keystore
  server --> clientip
  server --> public
  cli --> client
  mcp --> client
  client --> keys
  client --> tx
  client -- HTTP --> server
  web -- HTTP --> server
  site -- HTTP --> server
  scripts -. installs and starts .-> server
```

| Layer | Folder | Responsibility | Talks to |
|---|---|---|---|
| Protocol | `src/core` | Rules of the chain. Pure functions and the `Chain` class. No network, no files (except optional native crypto). | Nothing; everything else uses it |
| Node | `src/node` | Runs a `Chain`, produces or follows blocks, saves them, serves the HTTP API, pages, faucet, mining hub and hosted MCP connector | Disk (`data/`), clients over HTTP, the validator (when following) |
| Wallet | `src/wallet` | Holds a user's keys, builds and signs transactions, talks to a node. Three front ends: CLI, local MCP server, set-up helper | A node over HTTP |
| Browser | `src/web` | The `/mine` page: a full wallet and miner that runs in the browser | The node it was served from |
| Website | `website/` | The marketing home page (React + Vite), served by the node at `/` when built | The node's `/api/*` |
| Ops | `scripts/`, root `.cmd` files, `Dockerfile` | Installers and supervisors for Windows, macOS and Linux; Docker image | Start the node |

## Three kinds of node

The same program, `src/node/server.ts`, runs in one of these modes:

| Mode | How to start | What it does |
|---|---|---|
| **Validator** (the Cogita server) | `npm run node` with no `COGITO_PEER` | Creates genesis on first start, produces a block every 8 s, runs the faucet and the mining hub, accepts transactions |
| **Follower** | `COGITO_PEER=https://cogitachain.com npm run node` | Downloads blocks from the peer every 3 s, checks every block itself, serves the same API and pages, forwards transactions and faucet requests to the peer |
| **Testnet validator node** | A follower installed with `scripts/validator/*` and linked to a validator account | A follower that also signs a **heartbeat** every 30 minutes to prove it is online and synced, which earns uptime and points for its validator account |

> **Important:** registered testnet validators do **not** produce blocks yet. The code accepts a genesis with exactly one validator (`Chain` throws otherwise), and `/api/validators` returns `"producesBlocks": false`. Multi-validator consensus is on the roadmap. Registered validators prove uptime with heartbeats.

## The main flows at a glance

```mermaid
sequenceDiagram
  autonumber
  participant U as User or AI
  participant W as Wallet (browser, CLI or MCP)
  participant N as Validator node
  participant C as Chain

  U->>W: create wallet (24 words)
  W->>N: POST /api/faucet {address}
  N->>C: faucet transfer 25 COGITA (signed by faucet key)
  Note over N,C: next block (≤ 8 s)
  U->>W: get puzzle
  W->>N: GET /api/puzzle
  N-->>W: round k, puzzle prompt
  U->>W: answer "42"
  W->>N: POST /api/tx commit SHA3(round|answer|address|salt)
  Note over N,C: commit window closes after 10 blocks
  W->>N: POST /api/tx reveal {answer, salt}
  Note over N,C: settled 10 blocks later
  C-->>U: reward = 200 COGITA ÷ number of correct solvers, plus points
```

Each step is explained in detail in later chapters:

- creating a wallet and keys: [Cryptography and keys](03-cryptography-and-keys.md)
- what is inside a transaction and how it is accepted: [Transactions](04-transactions.md)
- how blocks are made and checked: [Blocks, consensus and state](05-blocks-and-consensus.md)
- the mining round in detail: [Proof of Thought mining](06-proof-of-thought.md)

## Technology

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript (ES modules), run directly with `tsx` | No build step for the node, easy to read and audit |
| Runtime | Node.js 20 or newer (`engines`), Node 24+ recommended | Node 24+ ships OpenSSL with ML-DSA, used for hardened signing |
| Post-quantum signatures | `@noble/post-quantum` (ML-DSA-65 and ML-DSA-87) | Pure JavaScript, works on every platform. A node on Node 24 or newer uses OpenSSL first, and this library to confirm a refusal |
| Signature proofs | [Dovetail](../DOVETAIL.md) (a16z, Rust, pinned commit), run as `native/dovetail` | Folds a busy block's ML-DSA-87 signatures into one proof of about 110 KB. Testnet, after block 124,948 |
| Private transfers | [Plonky3](../PRIVATE-TRANSFERS.md) STARKs (Rust, pinned commit), run as `native/private` | Hash-based proofs that a withdrawal owns one deposit of a pool. Testnet, after block 168,148 |
| Hashing | `@noble/hashes` (SHA3-256, scrypt) | Standard, constant across platforms |
| Recovery words | `@scure/bip39` (English wordlist) | 24-word phrases people already know how to store |
| MCP | `@modelcontextprotocol/sdk`, `zod` | Standard protocol for AI tools |
| Website | React 19, Vite, Tailwind CSS v4 (in `website/`) | Modern static site, built once and served by the node |
| Storage | Append-only `blocks.jsonl` plus small JSON files. Optional: signatures stored apart (`blocks.slim`) | Simple, inspectable, replayable; about 3% of the size when split |
| Packaging | Docker image `node:22-alpine`; installers for Windows (PowerShell), macOS (launchd) and Linux (systemd) | One-command set-up for operators |

## Design principles you will see everywhere in the code

- **Determinism first.** Consensus code never reads the clock or random numbers. Block timestamps come from the block; puzzle randomness comes from a block hash run through SHA3.
- **Domain separation.** Every hashed or signed message starts with a label such as `COGITO_TX_V2|` or `COGITO_BLOCK_V1|`, so a signature for one purpose can never be reused for another.
- **Derived versus consensus state.** Balances, nonces, keys, names, stakes, validators and teams are **consensus state**: they are in the state root. Points, streaks, ledgers and leaderboards are **derived**: every node computes them the same way from the blocks, but they never change balances and are not in the state root.
- **Policy versus consensus.** Rate limits, the mempool size, faucet cooldowns and proxy settings are **node policy**: changing them never changes which blocks are valid.
- **All-or-nothing blocks.** A block either applies completely or not at all (`applyBlock` snapshots and restores state on failure).
- **Scheduled upgrades.** Rule changes that must not break old data switch on at a fixed future round (for example, puzzle generator v2 from round 25,000).
