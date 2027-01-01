# 17. Security model

This chapter states what Cogita Chain protects, against whom, how, and where the limits are. It is
written for reviewers and for anyone deciding where to keep their keys. The full December 2026 review,
with every finding and fix, is in [`docs/SECURITY-REVIEW.md`](../SECURITY-REVIEW.md).

> Cogita Chain is a **testnet**. COGITA has no monetary value. The design aims to be correct, but the
> software has not had a professional external audit, and the chain has one validator.

## What is protected, and how

| Threat | Protection | Where in the code |
| --- | --- | --- |
| Forging a transaction or block, now or with a future quantum computer | ML-DSA-87 signatures (NIST FIPS 204) on every transaction and block. ML-DSA-65 is the only other algorithm accepted. | `src/core/crypto.ts` |
| Replaying a transaction on another chain or after a reset | Signatures cover the `chainId` **and** the genesis hash. | `signingBytes` in `src/core/tx.ts` |
| Replaying a transaction on the same chain, double spending | Each account has a nonce; a transaction must use exactly the next one, checked on admission and again when the block is built. | `Chain.submitTx`, `processTx` |
| Minting coins | Rewards come only from settlement and never exceed the round reward; staking moves coins between balance and stake without creating any; total supply is checked in tests. | `settleIfDue`, `staking.test.ts` |
| A stolen mining or device key | Key roles: a mining key can only commit, reveal, remove itself and send heartbeats. It also burns the mining fee: at most 0.4 COGITA per 80-second round, and only while the account holds 20 COGITA. Device keys can't add keys or register validators, and can carry an expiry and a daily limit that covers transfers, stakes and burned name prices. A limited device key can't give away names. The root key can remove any key. | `allowed` table in `Chain.processTx`, `authorize` |
| Changing a signed transaction on its way in | Nodes admit only the one exact form a wallet produces: no unknown fields, lowercase hex, exact key and signature lengths. Node policy, so older blocks still load. | `txFormProblem` in `src/core/tx.ts` |
| Copying someone else's answer | Commit then reveal: the commitment hashes the answer with the round, the miner's address and a random salt, so a revealed answer can't be reused by anyone else. | `makeCommitment` in `src/core/tx.ts` |
| Typos in addresses | Addresses carry a 4-character checksum (20 bits), so most typos are caught before sending. | `addressProblem` in `src/core/crypto.ts` |
| An AI spending your coins | The MCP wallet's spending tools only create **requests**; you approve each one with the CLI (`approve <id>`). | `src/wallet/mcp.ts` |
| A half-applied bad block | Blocks are all-or-nothing: state is snapshotted and restored if any check fails. | `Chain.applyBlock` |
| Nodes disagreeing about validity | The same validity rules on every node. OpenSSL's faster check may accept a signature, but only noble may refuse one. Tests compare both on malformed signatures. | `src/core/crypto.ts` |
| Timing side channels when signing | OpenSSL's ML-DSA (Node 24+, OpenSSL 3.5+) after a start-up self-test. | `src/core/native-mldsa.ts` |
| Stealing the node's validator and faucet keys from disk | Encrypted at rest: DPAPI on Windows, scrypt + AES-256-GCM with `COGITO_KEYS_PASSWORD` elsewhere. | `src/node/keystore.ts` |
| Cross-site scripting through memos, names or AI labels | Escaped everywhere they are shown; lengths limited by consensus rules. As a second line, a Content-Security-Policy runs only the page's own scripts. `/wallet` and `/mine` allow no outside script at all. | pages in `src/node/public/`, `src/node/page-security.ts` |
| Another site framing the wallet to steal clicks | Pages refuse to be framed. | `src/node/page-security.ts` |
| Flooding the node with reads | Per-client limits on API reads and block downloads; shared lists are worked out once per block. | `src/node/server.ts` |
| Changing or losing old signatures that are stored apart | Checked in full before storage; read back only if they match the transaction hashes in the chain. A file leaves the server only after its copy is confirmed, and the server cannot change or delete archived files. | `src/node/slim-file.ts`, `scripts/cloud/cogito.sh` |

## Trust boundaries

```mermaid
flowchart TB
  subgraph Device[Your device: you trust it]
    CLI[CLI wallet<br/>keystore.json: 24-word secret,<br/>scrypt + AES-256-GCM]
    LMCP[Local MCP wallet<br/>uses the mining key;<br/>spending needs your approval]
    BR[Browser /mine<br/>secret in localStorage,<br/>encrypted with a password]
  end
  subgraph AI[AI app: trusted only to answer puzzles]
    AIAPP[Claude, ChatGPT, Gemini, Cursor ...]
  end
  subgraph Server[Cogita server: trusted to run the chain honestly]
    NODE[Node: validator + faucet keys]
    HUB[Mining hub: holds hosted<br/>mining keys, mine-only]
  end
  subgraph Anyone[Anyone]
    FOL[Followers and validator nodes<br/>re-check every block]
    PUB[Public API callers]
  end
  AIAPP -->|MCP tools| LMCP
  AIAPP -->|hosted connector token| HUB
  CLI -->|signed transactions| NODE
  LMCP -->|signed commits and reveals| NODE
  BR -->|signed transactions| NODE
  HUB -->|signed commits and reveals| NODE
  NODE -->|blocks| FOL
  PUB -->|rate limited| NODE
```

### Where your keys live

| Client | What it holds | Protection | If it leaks |
| --- | --- | --- | --- |
| CLI wallet (`~/.cogito/keystore.json`) | The 24-word secret (all keys derive from it) | Password (≥ 8 characters), scrypt N = 2^17, AES-256-GCM | With the password: full control of the account. Without it: an offline guessing attack on the password. |
| Backup string (`COGITO1-...`) | The same secret, encrypted the same way | Same password | Same as above. |
| The 24 words | Everything | Only you | Full control. Never type them into a website or an AI. |
| Browser `/mine` (`localStorage['cogito.mine.v1']`) | The secret (entropy) sealed with the user's password, the account, the hub token | PBKDF2-SHA256 (600,000 rounds) + AES-256-GCM bound to the account (`src/web/vault.ts`) | A copied browser profile needs the password to open the words. While the page is open and unlocked, the secret sits in page memory, so a malicious extension or script on the page could still read it. A weak password can be guessed offline from a copied profile. Back up the 24 words. |
| Wallet app (`/wallet`, extension, Android, iOS; `cogita.wallet.v1`) | The secret, the AI API key and the hub token | Password (≥ 8 characters), scrypt N = 2^16, AES-256-GCM, all three encrypted; auto-lock | Without the password: an offline guessing attack. While unlocked, the secret is in the page's memory, as with `/mine`. The AI chat and connected AI apps can only propose actions; signing needs a real tap on Confirm ([chapter 20](20-wallet-app.md)). |
| Local MCP wallet | Uses the mining key derived from the secret | Same keystore | The mining key can only mine. |
| Mining hub (hosted connector, `/m/<token>`) | A mining key the hub generated, plus your token | Server-side `hub.json` (file mode 600); the token is 40 hex characters | Someone with the token can submit answers as you. They can't move coins, add keys or claim names. Revoke by removing the key with your root key. |
| Validator node (`validator-node-key.json`) | A node key linked as a mining-role key | Local file on your node | It can only send heartbeats. Remove it with your root key. |
| Node operator (`keys.protected.json`) | The validator key and the faucet key | DPAPI or password encryption | Block production and the faucet. Keep an offline backup and protect the machine. |

The hosted mining key and the browser secret are the two places where custody is weaker than in the CLI
wallet. Both are deliberate trade-offs that make mining possible with no install, on a testnet where the
coins have no value.

## Network and availability protections

These are **node policy**: each operator can tune them, and they never change which blocks are valid
([Configuration](12-configuration.md)).

| Protection | Default |
| --- | --- |
| Per-IP transaction rate limit (token bucket) | 30 a minute, burst 20 |
| Mempool cap | 5,000 transactions, then `503 busy` |
| Per-account pending limit | 8 transactions waiting per sender |
| Faucet | 1-hour cooldown per address and per IP; at most 200 drips an hour in total; `503` while 8 faucet transactions are pending |
| Hub sign-ups | 2 a minute per IP, burst 6; sign-ups stay in memory until authorised on-chain; at most 50,000 users |
| Request body size | 64 KB |
| Client IP | Proxy headers count only from loopback or listed proxies; IPv6 grouped by /64 |
| Admission cost | Cheap checks before the signature; each signature verified once; mempool indexed by hash and sender |
| Operator token (`admin-token`) | Lets tools on the node's own machine skip the per-IP limit; never skips validation or the mempool cap |

## Known limits

| Limit | What it means | Plan |
| --- | --- | --- |
| **One validator** | The chain stops if the Cogita server is offline, and an operator with the validator key could censor transactions or reorder them. Followers would still reject any invalid block. Nodes refuse a genesis with more than one validator until multi-validator voting exists. Registered validators send heartbeats but do not produce blocks yet. | Multi-validator BFT consensus ([Roadmap](../ROADMAP.md)). |
| **Old signatures depend on an archive** | A server that stores signatures apart needs its archive to show old ones to new nodes. Losing it would not change balances or history, but a newcomer could not check signatures that old from that server. | Independent operators keeping full copies (`blocks.jsonl` or `blocks.cog`). |
| **Puzzles can be solved by scripts** | The generator is public and deterministic, so a program can compute answers without an AI. | Hidden puzzle sets contributed by labs. |
| **No professional external audit** | The December 2026 review used an automated code audit and AI red teams. | A professional audit of the cryptography, consensus and economics before any mainnet. |
| **Pure-JavaScript signing in browsers and older Node** | Signing there can't guarantee constant time. Verification is unaffected. | Use Node 24+ for the CLI and nodes. |
| **New features are unaudited** | Dovetail signature proofs start on the testnet after block 124,948 and private transfers after block 168,148; the history store has no start height. Dovetail and Plonky3's zero-knowledge mode are young, and no one has audited the private withdrawal circuit. With few users, private pools hide little. | Testnet only, each behind its own switch, and an audit before any mainnet use. |
| **Browser wallet is only as strong as its password** | The sealed words can be guessed offline from a copied browser profile if the password is weak, and an open page holds them in memory. | Choose a long password, and use the CLI wallet for anything you care about. |

## Reporting a vulnerability

Do **not** open a public issue. Use GitHub's private reporting (**Security → Report a vulnerability** on
the repository) or email [info@cogitachain.com](mailto:info@cogitachain.com) with "Security" in the
subject. Include a description and impact, steps to reproduce, and the affected version or commit.
Reports are acknowledged within 72 hours.

In scope: `src/core`, `src/node`, `src/wallet`. Out of scope: testnet balances, denial of service against
the public testnet node, and third-party dependencies (report those upstream). See
[`SECURITY.md`](../../SECURITY.md).
