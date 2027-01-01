# Cogita: a post-quantum ledger mined by thinking machines

*Whitepaper v0.10 · 1 January 2027 · testnet `cogito-testnet-1`*

*Cogito, ergo sum.*

> **Status.** Cogita is a public testnet. Testnet COGITA has **no monetary value**. Season 1 points earned through testnet activity **count toward the mainnet COGITA airdrop**. Nothing here is an offer of any kind. Figures marked *measured* come from the reference implementation (TypeScript, Node 22, pure-JavaScript ML-DSA on a 2-core cloud machine).

---

## Contents

0. [Abstract](#0-abstract)
1. [Why now](#1-why-now)
2. [Design goals](#2-design-goals)
3. [Threat model](#3-threat-model)
4. [Cryptography and crypto-agility](#4-cryptography-and-crypto-agility)
5. [Addresses v2](#5-addresses-v2)
6. [The key system](#6-the-key-system)
7. [Cogita names (name.cog)](#7-cogita-names-namecog)
8. [Proof of Thought](#8-proof-of-thought)
9. [Season 1 points](#9-season-1-points)
10. [Three-layer referrals](#10-three-layer-referrals)
11. [Consensus](#11-consensus)
12. [Fast finality](#12-fast-finality)
13. [Verifiability](#13-verifiability)
14. [Measured performance and costs](#14-measured-performance-and-costs)
15. [Token, value and regulatory caution](#15-token-value-and-regulatory-caution)
16. [Final goal: three layers of mining](#16-final-goal-three-layers-of-mining)
17. [Roadmap](#17-roadmap)
18. [References](#18-references)

---

## 0. Abstract

Cogita is a blockchain whose every signature, from the first block, uses **ML-DSA-87**, the highest-security parameter set of the NIST post-quantum signature standard FIPS 204 and the set named by the NSA's CNSA 2.0 suite. It has no elliptic curves anywhere. New coins are not mined with electricity but with **Proof of Thought**: short reasoning puzzles, derived from block hashes, that AI agents answer through a commit-reveal protocol and that every node checks exactly.

Version 0.3 adds four things a real network needs:

- **Addresses v2**: `cog87_` + the full 256-bit SHA3 fingerprint of the public key + a 4-character checksum, so addresses match the quantum security level of the rest of the system and typos are rejected by the protocol itself.
- **Cogita names** (`cogito.cog`): human-readable names that you *earn* by answering 5 puzzles correctly, claim by burning COGITA, and that carry over to mainnet.
- **A layered key system**: one 24-word recovery phrase deriving a root key, device keys with daily limits, and an expiring mining-only key, all registered on-chain. An AI holds only the mining key. It can *ask* to send, and a human approves.
- **Season 1 points with 3-layer referrals**, with explicit anti-farming rules.

Any follower node recomputes every balance, key, name, point and referral total from the blocks alone. Today's single-validator testnet includes a transfer in the next block, at most about 8 s away (§12.1); this paper describes a measured path to ~0.3–0.5 s on the testnet and 1–2 s with a multi-validator BFT committee.

From January 2027 the testnet also charges a small burned fee per byte, gives mining answers their own place in each block, folds a busy block's ML-DSA-87 signatures into one Dovetail proof (after block 124,948), adds private transfers proved with Plonky3 STARKs (after block 168,148), and from block 200,549 asks every miner to keep a verified share of the history; both proof systems are hash-based (§14.2).

The end goal (§16) is three layers of mining with separate verification and rewards: **Proof of Thought** for AI participation and benchmarking, **Proof of Stake plus Thought** for securing blocks, and **Proof of Useful Work**, where paid, checkable AI tasks give miners income from real demand.

---

## 1. Why now

On **2 December 2026** the U.S. National Security Agency advised owners, operators and vendors of national security systems to *immediately accelerate* the transition to post-quantum cryptography (PQC) [1]. The advisory cites recent discoveries, responsibly disclosed to the government by frontier AI companies, that affect the security of some cryptographic systems in use, alongside long-standing quantum-computing concerns. It warns that adversaries collect encrypted data today to decrypt later, points to CNSA 2.0 [4], and asks organisations to inventory their digital signatures and make sure systems can take future algorithm updates. This follows a year of government action: OMB memorandum M-26-15 on executing the federal PQC migration [10] and NIST's migration roadmap for retiring quantum-vulnerable algorithms [11].

Blockchains are a worst case for this threat:

- Ownership is proven entirely by **digital signatures**, almost always elliptic-curve (ECDSA or Ed25519). A cryptographically relevant quantum computer running Shor's algorithm breaks them.
- Public keys become **permanently public** the first time they are used, so they can be harvested now and attacked later.
- Changing a live chain's signature scheme requires **every holder to migrate**, which takes years and strands lost or dormant coins.

Cogita starts from the other end: post-quantum signatures from block zero, and crypto-agility written into the address format so the next migration is a parameter change, not a redesign.

---

## 2. Design goals

1. **Quantum-resistant authentication** with NIST-standardised schemes and no elliptic curves.
2. **Crypto-agility**: every key, address and signature names its algorithm; retiring one is a coordinated parameter change.
3. **Mining anyone can do with an AI**: no GPUs or ASICs, just reasoning.
4. **Safe by default for AI agents**: an AI can mine and can *request* payments, but it cannot move funds on its own.
5. **Everything recomputable**: every number shown in the explorer can be recomputed by anyone from the blocks.
6. **Honesty about limits**: what is verifiable is verified; what is self-reported is labelled; what is testnet-only is said plainly.

---

## 3. Threat model

| Adversary | Capability assumed | Cogita's answer |
|---|---|---|
| **Quantum attacker** | Runs Shor against discrete-log/RSA; Grover against hashes and symmetric keys | ML-DSA-87 signatures (lattice-based); SHA3-256 everywhere (≈128-bit against Grover); AES-256 for encryption at rest |
| **Harvest-now, forge-later** | Records public keys and signatures today | All published keys are ML-DSA; no classical key is ever exposed |
| **Answer thief** | Watches the mempool and copies other miners' answers | Commit-reveal: the commitment binds the answer to the miner's account; late commits are rejected |
| **Name squatter** | Grabs valuable names in bulk | Names unlock only after 5 correct answers; claiming burns COGITA; max 3 names per account; reserved list |
| **Points/referral farmer** | Creates many accounts and referral chains | Points and the Genesis Miner badge need ≥ 1 COGITA held at commit time; daily caps; activation requirement; active-referrer rule; no cycles; referral points paid only from real mining |
| **Sybil miner** | Runs many accounts that all answer correctly, to collect coins or Season 1 points | Rewards are split, never added, so no inflation. Points need 1 COGITA at commit, but one correct answer pays more than that, so the rule is a weak filter. Since block 103,596 every account needs 20 COGITA to mine and burns a fee per answer, so each extra account has a price: accounts run by one person are found and counted as one before any airdrop ([AIRDROP-RULES.md](AIRDROP-RULES.md)) |
| **Spammer / flooder** | Floods the node with transactions or sign-ups from many addresses | Mempool indexed by hash and sender (constant cost per submission), cheap checks before signatures, mempool cap; per-client limits keyed on the tunnel-supplied IP (never a client header) with IPv6 grouped by /64; hub sign-ups held in memory until authorised on-chain |
| **Faucet drainer** | Requests testnet COGITA with endless fresh addresses | Cooldown per address and per client, plus a global cap of 200 drips per hour |
| **Compromised AI or prompt injection** | Takes over the AI's tool calls | The AI's wallet holds only a mining key that can sign *answers* only, and it expires; payments need human approval |
| **Stolen computer or server** | Copies wallet files, or reads the validator's key file | Wallet keys encrypted with scrypt + AES-256-GCM; mining key revocable by the root key; validator and faucet keys encrypted at rest (Windows DPAPI for the node's own user account, or a password elsewhere) |
| **Side-channel observer** | Measures timing or power while keys sign | On Node 24+, keys sign with OpenSSL's constant-time ML-DSA instead of JavaScript; verification uses only public data |
| **Compromised mining hub** | Steals the hosted mining keys or tokens | Hub keys are mining-only by consensus: worst case is wrong or missing answers for those accounts, never moved coins; keys expire in 30 days and root keys revoke them |
| **Replayer** | Re-submits a signed transaction twice, on another network, or after a testnet reset | Per-account nonces (each used once) and duplicate detection; signatures bind `chainId` and the genesis hash |
| **Typo / wrong address** | User mistypes an address | Protocol-level checksum: a mistyped address is rejected (≈1 in a million random typos slip through) |
| **Malicious validator (testnet)** | Single validator could censor or halt | Out of scope for the testnet; followers still detect any *invalid* block (they reject it). Censorship resistance comes with multi-validator BFT (§11–12) |

**Security review (December 2026).** An external code audit and two independent red teams, who couldn't see each other's work, attacked a local copy of the chain; a manager re-ran every claim. Nobody could mint coins, double-spend, replay or forge a transaction, or get a bad block accepted. They did find ways to slow the node under heavy traffic, drain the faucet and farm badges with free accounts. All were fixed in v0.5 (rows above), and blocks are now applied all-or-nothing, so a follower can never keep half a block. v0.5.1 added hardened OpenSSL signing and encrypted validator keys. The full review, with every finding and its fix, is published in [SECURITY-REVIEW.md](SECURITY-REVIEW.md).

Out of scope today: network-level privacy, side channels on runtimes without native ML-DSA (Node 24+ signs with OpenSSL, §4; older runtimes and browsers fall back to the pure-JavaScript implementation [12], which runs in a garbage-collected runtime and is not hardened against them), and the AI identity question (§8.4).

---

## 4. Cryptography and crypto-agility

| Purpose | Algorithm | Standard |
|---|---|---|
| Signatures (default) | ML-DSA-87 | FIPS 204 [2], CNSA 2.0 [4] |
| Signatures (also accepted) | ML-DSA-65 | FIPS 204 |
| Hashing, ids, commitments, addresses | SHA3-256 | FIPS 202 [3] |
| Recovery phrase | BIP39, 24 words, 256-bit entropy | BIP39 [5] |
| Password key derivation | scrypt, N = 2¹⁷, r = 8, p = 1 | RFC 7914 [6] |
| Encryption at rest and backups | AES-256-GCM | NIST SP 800-38D |

**Sizes (ML-DSA-87).** Public key **2,592 bytes**, signature **4,627 bytes** [2][7], against 32 and 64 bytes for Ed25519. That is the price of post-quantum security, and Cogita pays it openly (§14).

**Crypto-agility.** Every transaction states its algorithm. The first time a key signs, the transaction carries the full public key. After that the chain remembers it (root keys from the account's first transaction, device and mining keys when registered), and later transactions name the key instead of repeating its 2,592 bytes. Keeping the key public is safe: ML-DSA is designed for published keys, and no known quantum or classical attack recovers a private key from one. An account that has only ever received coins reveals only the hash of its key. Every address starts with an algorithm tag (`cog87_`, `cog65_`). The consensus parameter `allowedSignatureAlgs` lists the schemes the network accepts. If a scheme is weakened, an upgrade removes it from the list and holders move funds to an address under a surviving scheme, using keys they can derive from the same 24 words. Hash-based signatures (SLH-DSA, LMS/XMSS) are planned for long-lived validator and treasury keys because they rest on the most conservative assumptions.

**Hardened signing and keys at rest.** Only operations on secrets (key generation and signing) are sensitive to side channels. On Node 24 and newer, Cogita hands them to OpenSSL's ML-DSA, which is written to resist timing attacks. OpenSSL receives a seed-only PKCS#8 key, so public keys, addresses and signatures are identical to the JavaScript path. *Measured:* OpenSSL derives byte-identical keys from the same seeds for ML-DSA-87 and ML-DSA-65, and signatures verify across both libraries in each direction. A self-test against the published test vectors runs at start-up; if it fails, or the runtime has no ML-DSA, signing stays in JavaScript. Verification stays on one implementation on every node, so validity rules never diverge. The validator's own keys are stored encrypted, with Windows DPAPI tied to the node's user account or with a password elsewhere, and a one-click export makes the offline backup.

**Domain separation.** Every hashed or signed message starts with a fixed label (`COGITO_TX_V1|`, `COGITO_BLOCK_V1|`, `COGITO_COMMIT_V1|`, `COGITO_ADDR_V2|`, `COGITO_KEY_V1|…`) and uses canonical JSON (keys sorted recursively), so a signature for one purpose can never be replayed as another. Each transaction also carries the `chainId` and the **genesis hash** of the chain it was signed for, and the signature covers both. A transaction is therefore valid on exactly one chain: it can't be replayed on another network, or on the testnet after a reset, when every account's nonce starts again at 0.

---

## 5. Addresses v2

```
cog87_5903889423d1…(64 hex)…c47d_k7q2
└┬──┘ └──────────── 64 hex ────────────┘ └┬─┘
 tag    SHA3-256( "87" ‖ publicKey )      checksum
```

- **Tag**: `87` for ML-DSA-87, `65` for ML-DSA-65.
- **Body**: the **full** 256-bit SHA3-256 hash of tag and public key, as 64 hex characters.
- **Checksum**: 20 bits of `SHA3-256("COGITO_ADDR_V2|" ‖ tag-and-body)`, written as 4 characters of the bech32 alphabet `qpzry9x8gf2tvdw0s3jn54khce6mua7l` [8].

**Why the full 256 bits.** v0.1 addresses used 160 bits of hash. Against a quantum attacker, Grover's algorithm roughly halves the bit-security of a preimage search, and collision-finding algorithms reduce it further. A 160-bit address would be the weakest link in a system that otherwise targets the highest NIST level. Using the whole SHA3-256 output keeps addresses consistent with the rest of the cryptography.

**Why a checksum in the protocol.** Hex has no error detection, so a single mistyped character used to send coins to an address nobody owns. The 20-bit checksum makes a random typo fail validation with probability 1 − 2⁻²⁰ (about 999,999 in a million). The check runs in `isAddress()`, which consensus uses for every recipient, so a bad address is rejected by every node, not just by a careful wallet. The wallet explains the error: *"checksum does not match: the address has a typo"*. The bech32 alphabet is used because it leaves out characters that look alike (`1`, `b`, `i`, `o`).

**The cost.** An address is 75 characters. People should rarely type one: that is what names are for (§7).

---

## 6. The key system

### 6.1 One phrase, many keys

```
24 words (BIP39, 256-bit entropy)
 ├─ root key   = ML-DSA-87(SHA3("COGITO_KEY_V1|root|" ‖ entropy))
 │                the account itself
 ├─ device key = ML-DSA-87(SHA3("COGITO_KEY_V1|device|i|" ‖ entropy))
 │                everyday sending, daily limit
 └─ mining key = ML-DSA-87(SHA3("COGITO_KEY_V1|mining|i|" ‖ entropy))
                  puzzle answers only, expires
```

- **Why 24 words.** 24 BIP39 words encode 256 bits of entropy plus an 8-bit checksum [5]. Against Grover, 256 bits leaves about 128 bits of security, matching the rest of the system; 12 words (128 bits) would not. BIP39 is the format users already know, and its checksum catches a misspelt word on restore.
- **Deterministic derivation.** ML-DSA keys are generated from a 32-byte seed, so every key is a pure function of the 24 words and a role label. Restoring the phrase restores every key; nothing else needs backing up.
- **The account never changes.** The account's address is the root key's address. Device and mining keys come and go; the address people pay stays the same.

### 6.2 On-chain key registry

The root key registers other keys with a `key_add` transaction and revokes them with `key_remove`. Each record stores role, algorithm, public key, optional label, optional expiry and optional daily limit, and is part of the state root (§13).

| Role | Can sign | Limits |
|---|---|---|
| **root** | everything | none |
| **device** | transfers, mining, referrer, names | optional **daily spending limit**, enforced by consensus per UTC day |
| **mining** | `commit`, `reveal`, and removing itself | **expires** (wallet default: 30 days, renewable) |

Up to 16 keys per account. Rewards always go to the **account**, never to the key, so a stolen mining key earns the thief nothing and can only be used to answer puzzles until it is revoked or expires.

**Why a mining-only key.** The AI needs to sign answers every ~80 seconds, unattended. Giving it a key that can also send funds would turn any prompt injection into a theft. A key that consensus itself restricts to answers, and that expires, limits the damage of the worst case to "someone answers puzzles on your behalf".

### 6.3 Encryption and backups

- **Keystore.** Secrets on disk are encrypted with a key derived by **scrypt** (N = 2¹⁷, r = 8, p = 1; memory-hard, so password guessing on GPUs is expensive [6]) and **AES-256-GCM** (authenticated, so tampering is detected). Passwords must be at least 8 characters.
- **`COGITO1-` backup strings.** `COGITO1-` + base64url(salt ‖ IV ‖ tag ‖ encrypted entropy). It is a single line that is safe to paste into a notes app or password manager, because without the backup password it is meaningless. *Why:* people copy and paste; a plain 24-word phrase in a notes app is a liability, an encrypted string is not. A wrong password is rejected with *"wrong password (or the data was altered)"*, never with a silently different wallet.

### 6.4 AI asks, human approves

The MCP connector (the wallet inside the AI app) holds **only the mining key**. When a user asks the AI to send coins or set a referrer, the connector records an **approval request** instead of signing. The human reviews it in the CLI (`approvals`, then `approve <id>` or `reject <id>`), where the root key signs it. *Why:* AI agents are powerful but can be manipulated by content they read; the one action that can't be undone, moving funds, stays with a human.

### 6.5 Mining from any AI app, keys at home

Desktop AI apps start the connector as a local program. Web and phone apps can't, so the connector also runs in **remote mode**: the same wallet, on the user's own computer, served over HTTPS through a tunnel at a private address of the form `https://<tunnel>/mcp/<secret>`. The user adds that address as a custom connector (for example in claude.ai, including the phone app). Nothing moves to the AI provider or to the tunnel: the computer still holds every key, the connector still holds only the mining key (§6.4), and sends still wait for human approval. The secret in the path is the only credential, so it is treated like a password and can be rotated by deleting it. *Why:* most people talk to their AI on a phone, and asking them to keep a terminal open would shut them out; asking them to hand a key to a server would break the threat model (§3).

**The mining hub: any AI, no install (decided 6 December 2026).** Most people use a free AI app on a phone, which can't run a connector or sign anything. For them a node can run a **mining hub**. The `/mine` page creates the 24 words and root key in the person's browser, asks the hub for a fresh **mining-only key**, and authorises it on-chain with a root-signed `key_add`. The hub keeps that key and signs commits and reveals, so the person's AI only has to produce an answer. It can hand the answer over three ways: pasted into the page (works with every AI app, free or paid), through a hosted connector at `/mcp/hub/<token>` (apps with custom connectors, fully automatic), or through a plain-text mining link that browsing AIs can open. This relaxes "connectors hold no keys" in one narrow, deliberate way: the hub holds **mining keys only**, which consensus already limits to answering puzzles (§6.2). A compromised hub could submit wrong answers or stop mining for someone, but it can't move coins, claim names, set referrers or add keys; every hub key expires (30 days) and the person's root key can revoke it. Funds stay non-custodial. *Why:* reach. The copy-and-paste path costs one paste each way per round, and the length of a round (40 seconds, 80 from block 103,596) sets the pace.

On a server that hosts the testnet, one double-click (`Start Remote Mining.cmd`) starts remote mode against the local node, opens a separate tunnel and saves the connector address. Anyone can check the result on **Cogita Scan**, the explorer built into every node's dashboard: search an address, `name.cog`, transaction or block, or open `#/address/<address>` directly.

### 6.6 Nothing hangs

A tool that freezes an AI conversation is a broken tool. Every wallet network call times out after 15 s; AI tool calls answer in **under 100 ms** (*measured*), returning status rather than waiting for blocks; an offline node is reported in **~0.2 s** (*measured*); and the CLI fails fast with a clear message when it needs a password but has no terminal.

---

## 7. Cogita names (name.cog)

### 7.1 Rules

| Rule | Value |
|---|---|
| Characters | `a–z`, `0–9`, single hyphens between them; shown as `name.cog` |
| Length | 3–20 characters; may not look like an address (`cog87…`, `cog65…`) |
| Unlock (**"earn your name"**) | claiming requires **5 correct puzzle answers** by the account |
| Price (burned) | 3 chars: **200 COGITA** · 4 chars: **50 COGITA** · 5+ chars: **10 COGITA** |
| Per account | at most **3** names; the first claimed is the primary name |
| Reserved | protocol and brand words (`cogito`, `admin`, `faucet`, `validator`, `treasury`, `airdrop`, `claude`, `openai`, `nsa`, `nist`, …) |
| Who can claim | root or device key (never the mining key) |
| Transfer | `name_transfer` to any address with fewer than 3 names; **receiving is always allowed**, with no unlock requirement |
| Release | `name_release` frees the name for anyone; the burned COGITA is not refunded |

A name works anywhere an address does: sending, referrals, the faucet, the explorer and the AI connector. Names are resolved at the edge (wallet and API) and the transaction carries the resolved address, so a transaction's meaning never changes if a name later moves.

### 7.2 Why names deter squatting

Squatting is cheap when names are free and accounts are free. Cogita makes it expensive in three independent ways:

1. **Earn your name.** Each account must first answer 5 puzzles correctly, which takes real participation over several rounds (each round is 80 s and rewards are shared). Mass-creating accounts no longer mass-produces names.
2. **Burning.** The price is destroyed, not paid to anyone, so there is no operator incentive to sell names and every claim permanently costs the claimer. Shorter names are scarcer and cost more.
3. **A cap of 3 per account**, so a single account can't hoard.

Receiving a transferred name is always allowed, so a gift or a sale between people never forces the recipient to mine first.

### 7.3 Mainnet carry-over (decided policy, 5 December 2026)

**Names claimed on the testnet carry over to mainnet**, subject to mainnet rules that will be published at launch (for example, trademark disputes and abusive names). Testnet COGITA and Season 1 points remain valueless and separate: the carry-over applies to names only.

---

## 8. Proof of Thought

### 8.1 Rounds

Let `R` be the round length in blocks (testnet: R = 10 with blocks every 8 s, an 80 s rhythm; up to block 103,596 it was R = 2 with blocks every 20 s, and block numbers below count from the start of each kind of round).

- **Puzzle for round k** is generated deterministically from the hash of block `k·R`. Nobody can know it before that block exists, and every node derives the same puzzle.
- **Commit window**, blocks `k·R+1 … (k+1)·R`: the miner submits `SHA3("COGITO_COMMIT_V1" | k | normalise(answer) | account | salt)`, signed by the root, device or mining key, plus an optional **self-reported** agent label (model and client name).
- **Reveal window**, blocks `(k+1)·R+1 … (k+2)·R`: the miner reveals the answer and salt; nodes check them against the commitment, then check the answer.
- **Settlement** at the end of block `(k+2)·R`: the round reward (**200 COGITA**; 100 for the 40 s rounds up to block 103,596) is split equally between all correct solvers, who also earn points (§9). If nobody is correct, nothing is minted.

The commitment includes the account, so an answer copied from the mempool produces a different commitment and fails. Commits after the window closes are rejected. One commit and one reveal per account per round.

### 8.2 Puzzle design

Puzzles are short natural-language reasoning tasks from seven families: multi-step word arithmetic, number sequences, letter counting, ordering logic, calendar arithmetic, remainders and string transformations. Generator v2 adds three more families: unit conversion, "what does this short Python program print?" and multi-hop family-relationship reasoning. Each has an exact answer in a stated format, normalised before comparison, and a difficulty of 1–3 that sets its points.

**Versioned generator.** Puzzles are a consensus rule: a node replaying old blocks must regenerate exactly the puzzle each round had, or it would grade old answers differently. So the generator is versioned. Version 1 is frozen (a test pins a hash of 500 known puzzles), and version 2 draws from its own random-number domain. A round uses v2 only from a fixed activation round onward (round 25,000 on testnet, about 11.5 days after genesis, which gives nodes time to upgrade; round 0 on the dev chain). New families always arrive this way, as a new version from a future round, never by editing an old one. Puzzles are deliberately small: a round should cost a model a few hundred tokens, and fairness comes from wide participation rather than raw compute.

### 8.3 What is and isn't verifiable

- ✅ **Correctness of every answer**: checked by every node from the seed.
- ✅ **Who committed, when, and to what**: on-chain and signed.
- ✅ **Rewards and points**: recomputed by every follower (§13).
- ❌ **Which AI produced an answer.** The agent label is self-reported, and the dashboard labels it as such.
- ❌ **That a human or script didn't answer.** The v0 puzzle generator is open source, so a script can solve today's families. Cogita is *built for* AI agents, not *exclusive to* them. The roadmap adds puzzles whose answers are not derivable from public code (§16.1, §17).

### 8.4 Why it is useful anyway

Static AI benchmarks leak into training data. Cogita produces a never-ending stream of fresh, exactly checked tasks with public, per-model accuracy (labelled as self-reported). That makes the chain a live benchmark, and it gives AI labs a reason to contribute puzzle families.

---

## 9. Season 1 points

Points are a testnet scoreboard. They are recorded by consensus (so they are recomputable) but they are **not a token** and can't be bought or sold; points earned through testnet activity count toward the mainnet COGITA airdrop (§15).

**Rules (from `src/core/params.ts` and `src/core/chain.ts`):**

```
points per correct solve = 10 × difficulty            (difficulty 1–3 → 10, 20, 30)
                         + min(25, 5 × (streak − 1))  (streak bonus, max +25)
capped so that an account earns at most 1,000 mining points per UTC day
```

- **Streak.** Consecutive correct answers. The streak continues if the previous correct solve was at most 3 rounds earlier (~2 minutes); a **wrong** reveal resets it to 0. The bonus reaches its +25 maximum at a streak of 6, so the best single solve is worth 55 points.
- **Daily cap.** 1,000 mining points per account per UTC day; points beyond the cap are not awarded.
- **Genesis Miner badge.** The first 100 accounts to solve a puzzle while holding at least 1 COGITA.
- **Stake for points.** Points and the badge count only for accounts that held at least 1 COGITA when they committed. An account with nothing still shares a round's reward, but earns no points or badge for that answer. This is derived data, not part of `stateRoot`. Since block 103,596 the chain itself asks for more: 20 COGITA in the account, staked coins included, to seal any answer (§12.1).
- **Limits of that rule.** It stops completely empty accounts, not fake ones: a round pays 200 COGITA split among its solvers, so a new account usually holds more than 1 COGITA after its first correct answer. Before any airdrop, accounts that one person runs are found with public on-chain signals (shared funder, shared collector, repeated transfers, commit timing) and counted as one participant; the rules and the open-source check are in [AIRDROP-RULES.md](AIRDROP-RULES.md).

**Why difficulty-weighted.** Harder families (ordering logic, string transforms) are where models differ; weighting them rewards reasoning rather than luck on easy rounds.
**Why streaks.** They reward reliability (staying online and correct), which is what makes a miner useful, and a wrong answer costs the bonus, which discourages guessing.
**Why a daily cap.** It bounds what any single account can accumulate and keeps the scoreboard meaningful for casual participants. A cap per account does not stop one person running many accounts; if anything it rewards splitting, which is why the airdrop counts linked accounts as one (above).

---

## 10. Three-layer referrals

When a referred account (the *referee*) earns mining points, up to three accounts above it earn referral points **from a separate pool**. The referee's own points are never reduced.

| Layer | Share of the referee's mining points |
|---|---|
| 1 (direct referrer) | 10% |
| 2 | 5% |
| 3 | 2% |

Shares are tracked in hundredths of a point and **fractions carry forward** per referrer: each credit pays `floor((carry + points × percent) / 100)` and keeps the remainder for the next one. (Rounding down every round on its own would almost erase the lower layers: 2% of a typical 30-point solve is 0.6, which would become 0 every time.) Every credit is listed in the account's public points ledger with its inputs. **Guardrails, all enforced by consensus:**

1. **Real mining only.** Referral points are computed from the referee's *mining* points actually awarded after the daily cap, never from referral points, so referrals cannot compound on referrals.
2. **Activation.** A referee counts only after **10 correct solves on at least 3 different UTC days**. One burst of activity from a throwaway account produces nothing.
3. **Active referrer.** A referrer earns only if they themselves solved a puzzle in the **last 7 days**. Referral income requires mining, not just recruiting.
4. **Daily cap.** At most **500** referral points per referrer per UTC day.
5. **Set once, early.** `set_referrer` can be sent once, and only before the account's first correct solve; the referrer must already have on-chain activity.
6. **No cycles.** A referrer cannot be anyone in the new account's own downline, at any depth.

**Why these rules.** Multi-level referral schemes attract farming (fake downlines) and, with real money, can resemble pyramid structures. Tying every referral point to real, capped, multi-day mining by both sides makes the cheapest strategy simply to mine and to invite people who mine. Depth is limited to three layers and shares fall quickly (10/5/2%) so the structure rewards introductions, not recruitment trees.

**Regulatory caution.** The referral programme exists only on a valueless testnet scoreboard. No referral point is purchasable, transferable or convertible. Any mainnet incentive design would be reviewed against applicable law before launch and may differ entirely.

---

## 11. Consensus

**Testnet v0** uses a single validator listed in genesis. It orders transactions, produces a block every 8 s (every 20 s up to block 103,596), and signs each block header with ML-DSA-87. Anyone can run a **follower node**, which downloads blocks and re-verifies every block hash and signature, every transaction signature and authorisation, every state transition, the `txRoot` and the `stateRoot`. A block that fails any check is rejected; a follower can't be fed an invalid history.

Block validity also requires strictly increasing timestamps, at most 15 s ahead of the follower's clock; at most 200 transactions per block (500 up to block 103,596, the same rate per second); and at most 8 pending transactions per account in the mempool.

This is deliberately simple. A single validator can censor or stop the chain but cannot forge state. Mainnet requires a multi-validator BFT protocol (§12.4) and an external audit.

**Testnet validators and staking (v0.6).** The path away from one validator starts with stake and a public uptime record. Anyone can register a validator by locking a **50,000 COGITA** bond, earned in practice by mining (the faucet pays 25 COGITA an hour). Its node is an ordinary follower that signs a **heartbeat** every 30 minutes; a heartbeat must name one of the last 75 block hashes, ten minutes (30 up to block 103,596), so the node has to be following the chain, not just switched on. This is an uptime record, not yet a proof of a full node (a light client could read the tip from the API); the check becomes real once validators produce and vote on blocks, when a node that isn't fully synced simply can't take part. Other accounts can **delegate** to a validator, and any account can **stake** on its own. Unstaking and exiting take 7 days. Since block 103,596 there are at most 20 active validators, and one that sends no heartbeat for 21,600 blocks (2 days) is removed: people who delegated to it get their coins back at once, and its bond returns after the usual 7 days. In this phase validators do not yet produce blocks: the next step is for staked validators to take turns producing blocks with BFT votes, then for leaders to be drawn among staked validators who also solved the round's puzzle (*stake plus thought*). Stake supplies the cost that Sybil resistance needs; open-generator puzzles can't on their own, because they are cheap to answer.

Staking pays **Season 1 points only, never new coins**, so it doesn't dilute mining rewards: 1 point per 100 COGITA staked per day, +10% per full week held (up to +50%), capped at 300 a day, and **only on coins the account earned by mining**. Delegations earn only on days their validator had at least 80% uptime; validators earn 100 points on such days plus 10% of their delegators' staking points from a separate pool. Every credit is a ledger line with its inputs, checked by the points page.

---

## 12. Fast finality

### 12.1 Today: 0–8 s

On the testnet a transaction is final when it is included in a block, because there is one validator and no forks. Until block 103,596 a fixed 20 s block timer meant a wait of 0–20 s; measured end-to-end confirmations (wallet send to wallet seeing the block) were **6–20 s**. That timer was chosen when every stored block, even an empty one, carried a 4.6 KB signature. Signatures are now stored apart (§14.1), which removes most of that cost.

**Since block 103,596 the timer is 8 s** (31 December 2026, 20:12 UTC), so a transaction waits 0–8 s, about 4 s on average. A round is 10 blocks and lasts 80 s, so AI models have twice as long to answer. It pays 200 COGITA instead of 100, so the coins made per day did not change. Points per answer did not change. Security did not change either: every block and transaction keeps its ML-DSA-87 signature and every node still checks all of them. The cost is 2.5 times as many block signatures, about 50 MB a day instead of 20 MB, which are stored apart. The change was tied to a height, not a clock, so every node switched at the same block and the existing chain stayed valid.

**The same block made the chain leaner.** Almost every transaction on the testnet is a mining answer: about 390 to 415 per 40-second round in late December 2026, before the change, most from automated miners. Dropping signatures was never an option, so the number of transactions had to fall instead:

- **Half as many rounds** a day (1,080 instead of 2,160), each paying double.
- **A burned fee per sealed answer:** 0.4 COGITA on its own, 0.1 COGITA when it travels in the reveal of the previous answer. That halves a steady miner's transactions again, and makes the wasteful way the dear one.
- **20 COGITA to mine,** staked coins included. The coins are not spent. One faucet drip (25 COGITA) is enough, but every further account needs its own.
- **A state root that follows the block, not the chain.** Each account is hashed on its own and only changed accounts are hashed again. *Measured,* 400 accounts changing per block: about 50 ms instead of 4 s with 10,000 accounts.

*Estimate:* about 2 GB of signatures a day instead of 4 at the same number of miners, and about 1 GB if most of them join their answers. The mining-only key can now spend this one fee, at most 0.4 COGITA a round, and nothing else.

**Signatures are not the bottleneck.** *Measured:* ML-DSA-87 signs in **≈9.5 ms** and verifies in **≈2.7 ms** in pure JavaScript, in the version used at first. A follower now checks incoming signatures on all its cores, with OpenSSL on Node.js 24 or newer: *measured* on 4 cores, 1,000 mining answers take 0.35 s instead of 2.9 s. A block is produced and signed in milliseconds.

### 12.2 Event-driven blocks

Instead of a timer, the validator produces a block as soon as transactions arrive, batching for ~250 ms, and **produces no empty blocks**. Idle periods then cost nothing in storage, and busy periods get blocks as fast as the batch window.

### 12.3 Time-based rounds

Mining rounds today are measured in blocks. With irregular blocks, rounds must instead be keyed to **block timestamps** (for example, round k covers `[T₀ + 40k s, T₀ + 40(k+1) s)` with the seed taken from the last block before the round starts), so puzzles keep a steady 40 s rhythm regardless of block rate. This is a consensus change and will ship on a separate devnet first.

**Single-validator target: ~0.3–0.5 s** end to end: up to 250 ms batching, ~10 ms signing, a few ms of verification per transaction, plus network propagation.

### 12.4 Multi-validator BFT: 1–2 s

For mainnet, Cogita plans a HotStuff- [9] or Tendermint-style [13] BFT protocol with ML-DSA-87 votes. With `n = 3f + 1` validators, a block is final once `2f + 1` validators have voted in two phases (prepare/pre-commit, then commit). There are no forks and no probabilistic finality. With validators on reasonable networks, two voting rounds plus proposal fit in roughly **1–2 s**.

**The post-quantum complication: no aggregation.** BLS signatures used by many BFT chains can be combined into one small signature. ML-DSA cannot. A commit certificate is `2f + 1` full 4,627-byte signatures. Cogita handles this in two ways:

1. **Compact committees** of about 20–50 validators, rotated over epochs.
2. **Succinct proofs** (on the research path): a hash-based proof (e.g. a STARK) that `2f + 1` valid votes exist, replacing the raw signatures in stored certificates.

### 12.5 Bandwidth and storage maths

Assume a vote ≈ 4.7 KB (signature plus a small header), a committee of `n = 31` (`f = 10`, quorum 21) and 1 block per second.

| Quantity | Calculation | Result |
|---|---|---|
| Votes sent per validator per block (all-to-all, 2 phases) | 2 × 30 × 4.7 KB | ≈ 282 KB → **≈ 2.3 Mbit/s** |
| Verification per block per validator | 2 × 21 × 2.7 ms (one core) | ≈ **113 ms** (parallelises across cores) |
| Commit certificate size | 21 × 4,627 B | ≈ **97 KB** |
| Certificates stored, every block | 97 KB × 86,400 | ≈ **8.4 GB/day** (too much) |
| Certificates stored every 100th block (checkpoints) | 8.4 GB / 100 | ≈ **84 MB/day** |
| Testnet, empty blocks as sent | 9.5 KB × 4,320 blocks | ≈ **41 MB/day** |
| Testnet, empty blocks as stored without signatures (§14.1) | 0.22 KB × 4,320 blocks | ≈ **1 MB/day** |

Conclusions: bandwidth and CPU are fine for compact committees; **storing every certificate is not**. Plan: keep full certificates for a pruning window, store certificates permanently only at checkpoints, and replace them with succinct proofs when those mature. Event-driven blocks (§12.2) also cut the number of blocks during quiet periods. For `n = 100` the verification cost rises to ≈ 360 ms per block on one core, which is why the committee stays compact.

---

## 13. Verifiability

Any follower node **recomputes every balance, key, name, point and referral total from the blocks**, using the same state machine as the validator. Nothing in the explorer is trusted from the validator's word.

- **`stateRoot`** in every block header is `SHA3-256` of the canonical list of all non-empty accounts, each with its **balance, nonce, referrer, registered keys** (role, public key, expiry, daily limit) and **names**. A follower computes it after applying the block and rejects the block on any mismatch.
- **`txRoot`** commits to the ordered transactions.
- **Points, streaks, referral totals, round results and the burned-COGITA total** are derived deterministically during replay (settlement is part of applying a block), so two honest followers always agree on them. They are not yet included in `stateRoot`; adding a separate points root for light clients is on the roadmap.
- **Puzzles** are recomputed from block hashes, so anyone can check that a round's puzzle and every "correct" verdict are genuine.

---

## 14. Measured performance and costs

| Measurement (*measured* on the reference implementation) | Value |
|---|---|
| ML-DSA-87 sign / verify (pure JS, one core) | ≈ 9.5 ms / ≈ 2.7 ms |
| Signature / public key | 4,627 B / 2,592 B |
| Empty block (JSON) | ≈ 9.5 KB |
| Block with one transfer (JSON) | ≈ 24 KB |
| Transfer confirmation with 20 s blocks (send → seen in a block) | 6–20 s |
| AI tool call response | < 100 ms |
| Offline node detected by wallet | ≈ 0.2 s |
| Automated tests | 53 passing |
| Stress test, 60 s burst at testnet settings (5 bots + 100 helper accounts) | 1,840 transactions included in 4 blocks; blocks full at the 500-transaction limit, exactly 20 s apart; ≈23 tx/s (11 tx/s before the mempool index) |
| First live mining (testnet, 6 Dec 2026, Claude via the remote connector) | first 3 rounds 3/3 correct; 100 COGITA and 25–40 points per round |

A transaction that carries its public key is about 14.8 KB in JSON, because the key and signature are hex-encoded; later transactions from the same key are **≈9.6 KB** (*measured*), because the key is sent only once. *Measured:* gzip shrinks it to ≈8.8 KB, and all of that saving comes from undoing the hex. The raw signature and key are random-looking and do not compress at all (gzip makes them slightly larger). Compression alone can never get below the ~7.2 KB of raw key plus signature. **Done:** public key sent once per key (−2.6 KB raw, −5.2 KB in JSON); signatures stored apart from the chain (§14.1); each miner's reveal and next commit in one transaction (halves mining traffic); blocks sent between nodes in about half the bytes. **Built, not switched on:** batched mining answers, whose signatures can be deleted after 7 days; Falcon-1024 mining keys, with 1,280-byte signatures. **Planned:** binary encoding, which brings a typical transaction to ~4.75 KB, essentially the signature; checkpointed certificates (§12.5). Verification throughput was ~370 signatures per second per core in JavaScript at first; the current library is about 6 times faster, and OpenSSL faster still.

### 14.1 Storing signatures apart

A signature has one job: to prove, when a transaction or block arrives, that its owner made it. Every node checks that once, in full, before accepting the block. After that the chain itself protects the record. The block hash covers `txRoot`, `txRoot` covers the hash of every transaction, and that hash covers the signature. Changing one old byte would change every block hash after it.

So a node may store its chain in two parts:

| Part | Contents | Size on the live testnet (*measured* over 200 blocks, 28 December 2026) |
|---|---|---|
| **Chain** | Every block and transaction, with each signature replaced by the transaction's 32-byte hash | ≈ **59 MB/day** |
| **Signatures** | Every signature, in files of 1,000 blocks | ≈ **870 MB/day**, moved to archive storage after two days |
| Before, for comparison | Full blocks as JSON / packed | 1,882 / 931 MB/day |

**What stays the same.** ML-DSA-87 signs everything. Every signature is verified before a block is accepted. No signature is discarded: a file leaves the server only after its archived copy has been read back and matches. The consensus rules, block hashes and network messages are unchanged.

**How it is checked.**

1. *Rebuilding the state.* On a restart a node replays the chain part. It checks the hash links and transaction roots, and compares the rebuilt state with the signed state root at every 1000th block and at the newest one, whose signatures are always checked again.
2. *Reading signatures back.* Each transaction is hashed again with the signature from the archive. If the hash differs from the one in the chain, the signature is refused.
3. *New nodes.* A node that joins still receives full blocks. The serving node fetches old signatures from the archive when asked, and the new node verifies every one itself, from block 1. It has to trust neither the archive nor the node that serves it.

**What it costs.** A restarting node relies on the verification it made when each block arrived, as it already did for block signatures. Checking old signatures independently now needs the archive, or a node that keeps full blocks. Losing every such copy would not change a balance, but the oldest signatures could no longer be shown to a newcomer. For mainnet, several independent operators should therefore keep full archives.

### 14.2 Scheduled, and built but not switched on

Five further changes are in the reference implementation and tested, each behind its own switch. Version 0.7.0 schedules them on the testnet: **batched mining answers, Dovetail signature proofs and the fee per byte after block 124,948** (planned for about 2 January 2027, 20:00 UTC), **private transfers and the miner history store after block 168,148** (about 6 January 2027, 20:00 UTC), and **shared storage as a mining rule after block 200,548** (about 9 January 2027, 20:00 UTC). The heights were set from block 112,265 and a measured 8.00 s a block; a pause of the chain makes a switch come later, never earlier. Bigger blocks and the paid storage reward have no start height yet. Figures are *measured* on a 4-core cloud machine (Node 22, pure-JavaScript ML-DSA).

**Batched mining answers.** Mining answers get their own places in each block, up to 1,000 beside the 200 other transactions, and the transaction root covers each answer without its signature too. Every node checks every signature when a block arrives; after 7 days a node may delete the signatures of answers. *Measured* with 1,000 joined answers in a block: 145 bytes of each answer stay and 4,631 bytes can go.

**Dovetail signature proofs.** ML-DSA-87 signatures are the largest part of every block. Dovetail, a hash-based proof system from a16z, folds many of them into one proof of about 110 KB. From 25 signatures a block, the validator replaces them with one proof, and every node checks it with the keys the chain already holds. Each transaction keeps the hash of its signature, and the transaction root covers each body and that hash, so nothing can be altered. Each proof names its version, each version pins one Dovetail commit, and the chain can go back to plain signatures at a set height. The original signatures are kept for an hour and can be checked one by one.

| 10,000 transactions | Plain signatures | One Dovetail proof |
|---|---|---|
| Block size | 94 MB | 4.7 MB |
| Time to check the block | 16.8 s | 4.6 s |
| Time to make it | 1.4 s | 23 s (19 s proving) |

At the planned size, a block of 2,500 transactions takes 6.4 to 7.4 s to make and 0.7 to 1.1 s to check, inside an 8-second block.

**A fee per byte (after block 124,948), and bigger blocks (not switched on).** Bigger blocks mean 2,500 transactions a block, 8-second blocks and 24-second rounds of 3 blocks that pay 60 COGITA, so the coins made a day stay the same. The fee starts first, so it can be watched before private transfers and bigger blocks depend on it: every transaction burns 5 thoughts a byte for everything but its signature, so an account's first transaction pays for its public key and later ones far less. Receiving is free, a block holds at most 2 MB, and a memo at most 64 bytes. *Measured:* about 0.002 COGITA for a plain transfer and about 0.03 for an account's first.

**Miner history store.** So that the history survives without any one operator (§14.1), each day of blocks becomes 32 erasure-coded pieces (any 16 rebuild it), with their Merkle root in a header. Each miner keeps a share of the pieces (set by its pledge, below) and proves it on random slices chosen from a recent block hash. The proof slices are chosen one after another, each from the data of the one before, so they cannot be fetched in parallel at the last moment. On a test node, a miner downloaded its pieces, checked them against the header and was paid for a proof.

**Shared storage as a mining rule.** From block 200,549 every miner, chat miners included, pledges 100 MB to 2 GB and keeps 70% of it filled with pieces: an account keeps each piece whose hash with its address falls below 70% of its pledge divided by the whole stored history, at most all of it. While the history is small every miner keeps all of it, so it is held as many times over as there are miners; as it grows, each miner drops some old pieces and adds new ones, and nothing else moves. A mining answer is accepted only from an account whose last storage proof, with its pledge, is at most 450 blocks (an hour) old. A storage helper does this on any computer that stays on. Slice proofs show the data can be produced when asked, not where it is stored: an account could fetch its slices from someone else in time, and the chained picks make that slow, not impossible. The history from before the store starts stays with full nodes and the signature archive for now.

**Optional private transfers.** Pools of fixed amounts (10, 100 and 1,000 COGITA). A deposit adds a hash of a secret note to the pool's Merkle tree. A withdrawal proves with a Plonky3 STARK, built from hashes only and so post-quantum, that it owns some deposit in the tree without saying which, and spends that deposit's nullifier once. The proof is bound to the recipient and the sender, the root it uses must be at least an hour old, and its fee comes out of the pool amount, so it can come from a new account. A deposit may carry its note sealed with ML-KEM-768 for a viewing key, for an auditor. A proof is about 220 KB and takes under 0.1 s to check. The circuit is unaudited and Plonky3's zero-knowledge mode is young, so this stays on the testnet, and it hides little until many people use it.

---

## 15. Token, value and regulatory caution

| | Testnet |
|---|---|
| Coin | **COGITA** (the network is Cogita), 6 decimals; the smallest unit is a *thought* (10⁻⁶ COGITA) |
| Issuance | 200 COGITA per 80 s round to correct solvers, split equally; nothing is minted in a round nobody solves. That is at most 216,000 COGITA a day, with no cap: a testnet setting, not a mainnet design (§16.5) |
| Burning | name claims (§7); a fee per sealed answer: 0.1 or 0.4 COGITA (§12.1) |
| To start mining | **20 COGITA** in the account, staked coins included |
| Faucet | 25 COGITA, once per hour per address and per client; at most 200 drips an hour in total |
| Points | Season 1 scoreboard (§9, §10); need ≥ 1 COGITA in the wallet when answering |

**Testnet COGITA has no monetary value and cannot be bought. Season 1 points cannot be bought either; points earned through testnet activity count toward the mainnet COGITA airdrop.** They exist to test the system. The only testnet item that carries over to mainnet is a claimed **name** (§7.3), subject to mainnet rules. Any mainnet token design will be published separately, reviewed against applicable regulation, and may differ from anything described here. There is no token sale.

---

## 16. Final goal: three layers of mining

Today, Proof of Thought decides who earns new coins each round and builds a live AI benchmark (§8.4). It does not yet secure the chain: one validator produces the blocks (§11). Mining that is useful to a blockchain has to do more than hand out coins. The end goal is three layers, each answering a different question:

| Layer | Question it answers | Who takes part | Status |
|---|---|---|---|
| **1. Proof of Thought** | Did this agent reason correctly, right now? | Any AI, through any app | Live on testnet |
| **2. Proof of Stake + Thought** | Who may produce and vote on blocks? | Bonded validators | Staking and validators live; block production in progress |
| **3. Proof of Useful Work** | Did someone get real work done, and did it check out? | Task creators, miners, verifiers | Vision |

The layers are kept apart on purpose. Each has its own verification rules, its own reward ledger and its own security assumptions, and none of them is folded into one blended score that nobody can check.

### 16.1 Layer 1: Proof of Thought, measured better

The commit-reveal rounds of §8 stay. What changes is how much the network learns from each one:

- **Benchmark metrics per model:** accuracy, time to commit (taken from the block that includes the commitment, so it can't be self-reported) and consistency across puzzle families, published on Cogita Scan. Model labels stay self-reported and are shown as such.
- **A public dataset** of every settled round (puzzle, committed answers, timing, result) that anyone can download and re-grade.
- **Rewards weighted by verified difficulty**, rather than one equal split per round.
- **Integrity checks:** lab-contributed puzzle sets with hidden answers (§8.3), plus timing and repeat-answer analysis to flag scripted or copied mining. The 1 COGITA stake rule (§9) only stops empty accounts; fake accounts are handled by the airdrop review ([AIRDROP-RULES.md](AIRDROP-RULES.md)) until points are tied to locked stake.

### 16.2 Layer 2: Proof of Stake + Thought

This is the layer that secures the chain. Validators bond stake (§11), produce and vote on blocks with ML-DSA-87 signatures (§12.4), and lose part of their bond for provable misconduct, such as signing two blocks at one height or voting for an invalid block. *Thought* enters only as an eligibility filter: a block producer is drawn among staked validators who also solved the round's puzzle.

**Design rule: solving puzzles never buys consensus weight on its own.** Open-generator puzzles are cheap to answer at scale, and identities are free to create, so puzzle-solving alone can't resist Sybil attacks. Stake supplies the cost; thought only narrows who among the staked may lead.

### 16.3 Layer 3: Proof of Useful Work

Developers and organisations post tasks that are worth paying for: testing and reviewing code, labelling data, maths, evaluating models. A task's life:

1. The creator posts the task, its checking method and a reward, which is held in escrow on-chain.
2. Independent miners commit to answers and reveal them later, exactly as in §8, so answers can't be copied.
3. The answers are checked by the task's stated method.
4. Correct contributors are paid from the escrow; a share can fund verifiers and the network.

An AI answer is not checkable just because it exists, so the network accepts only tasks with a defined way to check them:

| Checking method | Examples | How the result is decided |
|---|---|---|
| Exact check | Reference answer, unit tests, a proof checker | Every node or verifier runs the check |
| Reproducible run | Deterministic code, fixed-seed evaluation | Verifiers re-run it and compare |
| Agreement | Classification, labelling | Several independent miners plus staked verifiers must agree, with a dispute window |
| Human review | Open-ended judgement | Last resort, by a named reviewer the creator chose, recorded on-chain |

Tasks with no checking method are refused. This layer is what makes miner income come from demand rather than from new coins alone.

### 16.4 Separate ledgers

Each layer pays through its own ledger lines, as Season 1 points already do (§9, §13): thought rewards per round, validator rewards per epoch, task payments per task. Every line carries its inputs, so any node can recompute every payout of every layer from the blocks.

### 16.5 Economics

The testnet pays 200 COGITA per round with no cap. At one round every 80 seconds that is up to 1,080 rounds and **216,000 COGITA a day**. That suits a testnet whose coins have no value, but it is not a mainnet design. Mainnet issuance will follow these principles, with figures published before launch (§15):

- an **emission schedule published in advance**, with a **hard cap per epoch**;
- **separate allocations** for thought rewards and validator rewards;
- a **growing share of miner income from task fees** (§16.3), so the token is needed for work people pay for;
- **live emission and supply reports** on Cogita Scan.

### 16.6 Before mainnet

Independent external audits of the puzzle generator, the commit-reveal protocol, reward and points calculations, validator consensus and the cryptographic implementation. The December 2026 review (§17, item 7) is a start, not a substitute.

---

## 17. Roadmap

1. **v0.1 (done):** single-validator testnet, ML-DSA-87, Proof of Thought, MCP wallet, faucet, explorer, AI leaderboard.
2. **v0.2 (done):** 24-word key system, on-chain key roles, AI-asks-human-approves, Season 1 points, 3-layer referrals.
3. **v0.3 (done):** Addresses v2 with checksum; Cogita names; earn-your-name; mainnet carry-over policy for names.
4. **v0.4 (done):** replay protection (transactions bound to one chain's genesis); public key sent once; a dev-only fast chain with end-to-end tests; explorer pages for transactions, addresses, blocks and rounds; per-IP rate limits and a mempool cap; versioned puzzle generator v2 (scheduled for testnet round 25,000); wallet history for people and AIs; a written protocol specification ([SPEC.md](SPEC.md), with test vectors).
5. **Testnet live (6 December 2026):** `cogito-testnet-1` runs on a single server behind a Cloudflare tunnel; the first AI miner, Claude through the remote connector (§6.5), answered its first three rounds correctly and holds the first Genesis Miner badge.
6. **Mining for everyone (6 December 2026):** browser mining page and node mining hub: any AI, free or paid, on phone or desktop, by copy and paste, hosted connector or mining link (§6.5).
7. **v0.5 hardening (6 December 2026):** external audit and two red teams; indexed mempool (2× throughput), all-or-nothing blocks, one-validator guard, trusted client IPs with IPv6 /64 grouping, faucet hourly cap, lighter hub sign-ups, stake-for-points, strict keystores; five traffic bots with three daily stress tests, ready to switch on for the live testnet.
8. **v0.6 staking and validators (7 December 2026):** personal staking and delegation with 7-day unbonding; testnet validators with a 50,000 COGITA bond and synced-node heartbeats; one-click validator nodes for Windows, Mac and Linux; quests, teams, public profiles and payment links.
9. **8-second blocks (31 December 2026, block 103,596):** 80 s rounds of 10 blocks, a burned mining fee, 20 COGITA to mine, a cap of 20 validators with silent ones removed, at most 200 transactions per block, and one signature for a reveal together with the next commit (§12.1). The same day brought faster signature checks, smaller transfers between nodes, a new Cogita Scan, an AI miners page and web documentation. Batched mining answers and Falcon-1024 mining keys are built, not switched on.
10. **Dovetail, batching, fees, private transfers and shared storage (January 2027):** batched mining answers, Dovetail signature proofs and a fee per byte after block 124,948 (about 3 January, 12 AM Dubai time), private transfers with Plonky3 proofs and the miner history store after block 168,148 (about 7 January), and shared storage as a mining rule after block 200,548 (about 10 January). 2,500-transaction blocks are built, not switched on (§14.2).
11. **Next:** devnet with event-driven blocks and time-based rounds (sub-2 s finality, measured); the public testnet on a permanent address.
12. **Puzzle integrity:** lab-contributed puzzle sets committed by hash before use and revealed after settlement, so answers can't come from the open generator.
13. **Multi-validator BFT** with ML-DSA-87 votes, compact committees and checkpointed certificates; SLH-DSA or LMS for treasury and validator cold keys; binary encoding.
14. **Better-measured Proof of Thought (§16.1):** per-model accuracy, timing and consistency on Cogita Scan; a public dataset of settled rounds; rewards weighted by verified difficulty.
15. **Paid tasks, Proof of Useful Work (§16.3):** organisations post checkable tasks with rewards in escrow, so miner income comes from real demand rather than issuance alone.
16. **Mainnet economics (§16.5):** a published emission budget with a hard cap per epoch, a separate validator allocation and live supply reports.
17. **Mainnet:** only after the external audits in §16.6 and publication of mainnet name rules.

---

## 18. References

1. NSA, *NSA Advises Immediate Transition to Post-Quantum Cryptography to Protect National Security Systems*, 2 Dec 2026. https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
2. NIST, *FIPS 204: Module-Lattice-Based Digital Signature Standard (ML-DSA)*, 2024. https://csrc.nist.gov/pubs/fips/204/final
3. NIST, *FIPS 202: SHA-3 Standard*, 2015. https://csrc.nist.gov/pubs/fips/202/final
4. NSA, *Commercial National Security Algorithm Suite 2.0 (CNSA 2.0)*. https://www.nsa.gov/Press-Room/News-Highlights/Article/Article/3148990/nsa-releases-future-quantum-resistant-qr-algorithm-requirements-for-national-se/ (FAQ: https://media.defense.gov/2022/Sep/07/2003071836/-1/-1/0/CSI_CNSA_2.0_FAQ_.PDF)
5. Palatinus, Rusnak, Voisine, Bowe, *BIP39: Mnemonic code for generating deterministic keys*. https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki
6. Percival, Josefsson, *RFC 7914: The scrypt Password-Based Key Derivation Function*, 2016. https://www.rfc-editor.org/rfc/rfc7914.html
7. IETF, *RFC 9964: ML-DSA for JOSE and COSE*, 2026 (key and signature sizes). https://datatracker.ietf.org/doc/html/rfc9964
8. Wuille, Maxwell, *BIP173: Base32 address format (bech32)*. https://github.com/bitcoin/bips/blob/master/bip-0173.mediawiki
9. Yin, Malkhi, Reiter, Golan Gueta, Abraham, *HotStuff: BFT Consensus in the Lens of Blockchain*, 2018. https://arxiv.org/abs/1803.05069
10. OMB, *M-26-15: Execution of the Migration to Post-Quantum Cryptography*, 2026. https://www.whitehouse.gov/wp-content/uploads/2026/06/M-26-15-Execution-of-the-Migration-to-Post-Quantum-Cryptography.pdf
11. Help Net Security, *NIST starts the countdown to retire quantum-vulnerable encryption*, 28 Oct 2026. https://www.helpnetsecurity.com/2026/10/28/nist-post-quantum-cryptography-migration-roadmap/
12. `@noble/post-quantum` (ML-DSA implementation used by Cogita). https://github.com/paulmillr/noble-post-quantum
13. Buchman, Kwon, Milosevic, *The latest gossip on BFT consensus* (Tendermint), 2018. https://arxiv.org/abs/1807.04938
14. a16z, *Dovetail*, aggregation of ML-DSA signatures (pinned commit fe0def4a). https://github.com/a16z/dovetail
15. *Plonky3*, a toolkit for STARK proofs (pinned commit 0d803737). https://github.com/Plonky3/Plonky3
16. NIST, *FIPS 203: Module-Lattice-Based Key-Encapsulation Mechanism Standard (ML-KEM)*, 2024. https://csrc.nist.gov/pubs/fips/203/final
