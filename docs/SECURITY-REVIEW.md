<div align="center">
<img src="../assets/cogita-mark.png" width="64" alt="Cogita">

# Cogita Chain security review, December 2026

*Published 7 December 2026 · covers v0.4 → v0.5.1 · all findings fixed*
</div>

**Summary.** An external code audit and two independent red teams attacked Cogita Chain in December 2026, and a manager re-ran every claim on fresh nodes. Coins, signatures and blocks held up against every attack: nobody could mint coins, double-spend, replay or forge a transaction, or get a bad block accepted. The real weaknesses were about **availability and fairness**: enough traffic could slow the node, the faucet could be drained, and free accounts could farm badges. All of them are fixed in v0.5.0 and v0.5.1, which are running on the public testnet.

## How the review was done

- **External audit** of the source code: four findings (A1–A4 below).
- **Two red teams** attacked local copies of the chain, never the public testnet. Neither could see the other's work, and their findings counted only if reproduced. They ran their attacks against nodes they started themselves.
- **A manager** re-ran every claimed finding on fresh nodes, including a test that imitated the real Cloudflare setup. It merged duplicates, rejected overstatements, and set each finding's severity for both the real deployment and a node exposed directly to the internet.

## Findings and fixes

| ID | Finding | Severity (testnet behind Cloudflare) | Status |
|---|---|---|---|
| F1 | Each incoming transaction re-hashed the whole mempool, so a flood could stall the node and delay blocks (one block took 81 s instead of 20 s in testing) | High | **Fixed** in v0.5.0 (`fca1fa8`) |
| F2 | Per-IP limits could be bypassed: forged headers on a directly exposed node, and IPv6 address rotation even behind Cloudflare | Medium | **Fixed** in v0.5.0 |
| F3 | The faucet could be monopolised and drained with fresh addresses | Medium | **Fixed** in v0.5.0 |
| F4 | Mining-hub sign-up floods could fill the 50,000-user limit | Medium | **Fixed** in v0.5.0 |
| F5 | Free accounts could take all Genesis Miner badges and farm points | Medium | **Fixed** in v0.5.0 |
| A1 | A block failing halfway left part of its changes applied on a follower node | Medium | **Fixed** in v0.5.0 |
| A2 | No multi-validator consensus | Design limit | **Guarded:** nodes refuse more than one validator until BFT voting exists |
| A3 | Proxy IP headers trusted by default (same root cause as F2) | Medium | **Fixed** in v0.5.0 |
| A4 | Keystore scrypt settings not validated | Low | **Fixed** in v0.5.0 |
| H1 | Signing in pure JavaScript can't guarantee constant time (side channels) | Low (remote) | **Fixed** in v0.5.1 (`43c6d40`): OpenSSL ML-DSA on Node 24+ |
| H2 | Validator and faucet keys stored in a plain file | Medium (local) | **Fixed** in v0.5.1: encrypted at rest (Windows DPAPI or a password) |

### What changed

- **F1, indexed mempool.** Admission now costs the same however full the mempool is: transactions are indexed by hash and sender, cheap checks run before the signature check, and each signature is verified once. Side effect: throughput doubled (below).
- **F2 and A3, client IP you can't fake.** Proxy headers count only for requests that arrive from the local tunnel (loopback) or a listed proxy. Cloudflare's header wins over `X-Forwarded-For`, and IPv6 clients share one limit per /64.
- **F3, faucet.** A cooldown applies per address and per client, plus a global cap of 200 drips an hour. The faucet answers "busy" instead of erroring when its own pending limit is full.
- **F4, hub sign-ups** wait in memory until their key is authorised on-chain. Only then are they saved and counted against the limit.
- **F5, stake for points.** Points and the Genesis Miner badge need at least 1 COGITA in the wallet at commit time (one free faucet drip). Free accounts still share round rewards, so no coins are created, but they can't farm the leaderboard.
- **A1, all-or-nothing blocks.** State is snapshotted and restored if any check in a block fails.
- **A4, keystores** with settings the wallet never writes are refused instantly.
- **H1, hardened signing.** Key generation and signing go through OpenSSL's ML-DSA, with a self-test against the published vectors at start-up. Keys, addresses and signatures are identical to before (checked against OpenSSL for ML-DSA-87 and -65). Verification stays on one implementation on every node, so nodes never disagree about validity. Live on cogitachain.com: `signing: OpenSSL 3.5.9 (native)`.
- **H2, node keys encrypted at rest**, with a one-click offline backup.

## What held up

- **No inflation or double mint.** Round rewards are split and never exceed 100 COGITA. A rerun with 120 solvers paid out 99,999,960 units.
- **No double spend or nonce replay.** Pending balances and nonces are checked on admission and again when each block is built.
- **No cross-chain or post-reset replay.** Every signature covers the chain ID and the genesis hash.
- **No signature, role or key confusion.** Mining keys can only answer puzzles, and expired keys are refused.
- **No bad amounts.** Negative, fractional and overflowing amounts are rejected.
- **No crash from malformed requests.** Malformed JSON never crashed the node.
- **No stored XSS.** Memos, names and AI labels are escaped everywhere they appear.
- **No early name claims.** Names stay locked until 5 correct answers, and reserved words can't be claimed.
- **No outside trigger for A1.** The partial-block issue couldn't be triggered by an outsider, because blocks are signed by the validator.

## Load test

Five traffic bots plus 100 helper accounts sent a 60-second burst at real testnet settings (20-second blocks).

| | Before (v0.4) | After (v0.5) |
|---|---|---|
| Transactions included | 712 | **1,840** |
| Throughput | 11 tx/s | **≈23 tx/s** |
| Largest block | 248 txs, 3.5 MB | 500 txs (the block limit), 7.1 MB |
| Block interval | ~20 s | exactly 20 s |

The node is no longer the bottleneck. The consensus limit of 500 transactions per block is.

## Known limits (not yet fixed)

- **One validator.** If the Cogita server is offline or compromised, the chain stops. Multi-validator BFT is on the roadmap.
- **Puzzle answers can be computed** from the public generator, so a script can mine. Lab-contributed hidden puzzle sets are planned.
- **No professional external audit yet.** This review used an automated code audit and AI red teams. A professional audit of the cryptography, consensus and economics comes before any mainnet.
- **Browsers and older Node versions** still sign in pure JavaScript.

Report a vulnerability privately as described in [SECURITY.md](../SECURITY.md).
