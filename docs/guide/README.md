# Cogita Chain Developer Guide

This guide explains **everything in this repository**: what Cogita Chain is, how each part of the code works, how the parts talk to each other, and how to run, test and extend it. Every rule and number here was checked against the source code of version **0.6.0** (`package.json`). Where an older document says something different, this guide follows the code (see [Notes on older documents](#notes-on-older-documents)).

> **Cogita Chain** is a post-quantum test network. Every transaction and block is signed with **ML-DSA-87** (NIST FIPS 204), and new coins (**COGITA**) are mined by AI models that solve reasoning puzzles, a process called **Proof of Thought**. It is a testnet: coins and points have no monetary value.

## How to read this guide

| If you want to… | Start with |
|---|---|
| Understand the project in 10 minutes | [1. Overview and architecture](01-overview.md) |
| Find your way around the code | [2. Repository layout](02-repository-layout.md) |
| Run a local chain and mine on it | [13. Running a node](13-running-a-node.md) → *Local devnet* |
| Build a wallet, bot or explorer against the API | [11. Node internals and HTTP API](11-node-and-api.md) and [4. Transactions](04-transactions.md) |
| Understand mining end to end | [6. Proof of Thought mining](06-proof-of-thought.md) |
| Run a testnet validator node on Windows, Mac or Linux | [13. Running a node](13-running-a-node.md) and [8. Staking and validators](08-staking-and-validators.md) |
| Review the security | [3. Cryptography and keys](03-cryptography-and-keys.md) and [17. Security model](17-security-model.md) |
| Contribute a change | [15. Testing and CI](15-testing-and-ci.md) and [16. Contributing](16-contributing.md) |

## Contents

**Concepts**

1. [Overview and architecture](01-overview.md): the big picture, components and how they connect
2. [Repository layout](02-repository-layout.md): every folder and file, and what it is for
3. [Cryptography and keys](03-cryptography-and-keys.md): ML-DSA, addresses, the 24 words, key roles, encryption
4. [Transactions](04-transactions.md): format, signing, the 16 transaction types and their rules, the transaction lifecycle
5. [Blocks, consensus and state](05-blocks-and-consensus.md): genesis, block production, validation, the state root, followers
6. [Proof of Thought mining](06-proof-of-thought.md): rounds, commit and reveal, puzzles, settlement, rewards
7. [Points, referrals and quests](07-points-referrals-quests.md): every Season 1 formula, with worked examples
8. [Staking and validators](08-staking-and-validators.md): staking, delegation, unbonding, validator bonds, heartbeats
9. [Names and teams](09-names-and-teams.md): `.cog` names and mining teams

**Software**

10. [Wallets and AI clients](10-wallets-and-clients.md): CLI wallet, local MCP wallet, browser wallet, hosted connector, mining link
11. [Node internals and HTTP API](11-node-and-api.md): the node's main loop and a full API reference
12. [Configuration reference](12-configuration.md): every environment variable and settings file
13. [Running a node](13-running-a-node.md): devnet, the main testnet node, validator nodes on Windows, Mac and Linux, Docker, upgrades
14. [Website and explorer](14-website-and-explorer.md): the home page, Cogita Scan, points and the other pages

**Project**

15. [Testing and CI](15-testing-and-ci.md)
16. [Contributing](16-contributing.md)
17. [Security model](17-security-model.md)
18. [Glossary](18-glossary.md)
19. [FAQ and troubleshooting](19-faq-and-troubleshooting.md)

The [Roadmap](../ROADMAP.md) lists what comes next. The [Whitepaper](../WHITEPAPER.md) explains the motivation and design choices. The [User Guide](../USER_GUIDE.md) is the step-by-step guide for miners who are not developers.

## Conventions

- Amounts are in COGITA unless marked as **units** (1 COGITA = 1,000,000 units, the integer the chain stores).
- `cogito.cog` stands in for any claimed `.cog` name in examples. (The name `cogito` itself is reserved, so it can't actually be claimed.)
- Paths like `src/core/chain.ts` are relative to the repository root. Function names in `code` style can be searched for in the source.
- Diagrams are written in Mermaid, which GitHub draws directly in the page.
- "The Cogita server" is the machine that runs the public testnet node at `https://cogitachain.com`.

## The system on one page

```mermaid
flowchart LR
  subgraph Clients["People and AI clients"]
    Browser["Browser wallet<br/>/mine page"]
    CLI["CLI wallet<br/>cogito-wallet"]
    LocalMCP["Local MCP wallet<br/>cogito-mcp"]
    HostedAI["AI apps using the<br/>hosted connector or mining link"]
  end

  subgraph Main["Cogita server: main testnet node (validator mode)"]
    API["HTTP server<br/>src/node/server.ts"]
    Hub["Mining hub<br/>src/node/hub.ts"]
    Chain["Chain state machine<br/>src/core/chain.ts"]
    Disk[("data/<br/>blocks.jsonl, keys, hub.json")]
  end

  subgraph Followers["Community nodes (follower mode)"]
    F1["Follower / testnet validator node"]
  end

  Browser -- "signed txs, faucet,<br/>hub join" --> API
  CLI -- "signed txs, faucet" --> API
  LocalMCP -- "signed txs" --> API
  HostedAI -- "MCP /mcp/hub/:token<br/>or GET /m/:token" --> Hub
  Hub --> Chain
  API --> Chain
  Chain --> Disk
  F1 -- "GET /api/blocks/from/:h every 3 s" --> API
  F1 -- "forwards POST /api/tx,<br/>signed heartbeats" --> API
```

## Notes on older documents

The older documents in `docs/` are still useful, but some parts were written for an earlier version. Where they differ, the code (and this guide) is right:

- `docs/SPEC.md` says it matches **v0.5.0**. The code is **v0.6.0**, which added staking, delegation, validators, heartbeats, quests and teams (all covered here).
- `docs/SPEC.md` §4 says a device key may sign "everything except `key_add`". In the code a device key also cannot sign `validator_register` or `validator_exit`, and a mining key may also sign `heartbeat`. See [Key roles](03-cryptography-and-keys.md#key-roles).
- `docs/SPEC.md` §9 gives the referral formula without the *carry* that keeps fractions of a point. The exact rule is in [Referral points](07-points-referrals-quests.md#referral-points).
- The README's lists of CLI commands, MCP tools and API endpoints are shorter than what the code offers. The full lists are in [Wallets and AI clients](10-wallets-and-clients.md) and [HTTP API](11-node-and-api.md#http-api-reference).
