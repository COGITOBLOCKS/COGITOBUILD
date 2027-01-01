<div align="center">
<img src="../assets/cogita-mark.png" width="64" alt="Cogita">

# Cogita Protocol Specification

*Version 0.6 · 11 December 2026 · matches code at v0.6.0*
</div>

This document defines the Cogita testnet protocol precisely enough to write a compatible wallet, node or block explorer without reading our code. Where this document and the code disagree, the code (`src/core/`) is authoritative and the disagreement is a bug in this document. Test vectors in §12 are checked by `test/spec-vectors.test.ts`, so they cannot silently drift.

The words MUST, MUST NOT and MAY are used as in RFC 2119.

**Contents:** 1 Conventions · 2 Cryptography · 3 Addresses · 4 Keys and wallets · 5 Transactions · 6 Transaction validity · 7 Blocks · 8 Mining rounds · 9 Settlement, points and referrals · 10 Names and teams · 11 Node API and policy · 12 Test vectors · 13 Known gaps

A longer, illustrated explanation of the same rules is in the [Developer Guide](guide/README.md).

---

## 1. Conventions

- **Hex** is lowercase, with no `0x` prefix.
- **Amounts** are integers in base units. `1 COGITA = 1,000,000 units` (6 decimals). Every amount, nonce, round, height and timestamp MUST be a JavaScript safe integer (|n| ≤ 2⁵³ − 1).
- **Timestamps** are Unix milliseconds (UTC). A **day** is `floor(timestamp / 86,400,000)`, i.e. a UTC calendar day.
- **SHA3** means SHA3-256 (FIPS 202), output as 64 hex characters.
- **Canonical JSON** (`canonicalJson`) is used for everything that is hashed or signed:
  - objects: keys whose value is `undefined` are dropped; the rest are sorted by JavaScript's default string order (UTF-16 code units; every key in the protocol is ASCII, so this equals byte order) and written as `{"k":v,...}` with no whitespace;
  - arrays: `[v,...]` in order, no whitespace;
  - strings, numbers, booleans and `null`: exactly as `JSON.stringify` writes them (non-ASCII characters are written as raw UTF-8, not `\u` escapes).
- **Domain separation.** Every hashed or signed message starts with a label such as `COGITO_TX_V2|`, so bytes meant for one purpose can never be valid for another.

## 2. Cryptography

| Purpose | Algorithm | Notes |
|---|---|---|
| Signatures (default) | **ML-DSA-87** (FIPS 204) | public key 2,592 B, signature 4,627 B, secret key 4,896 B |
| Signatures (allowed) | ML-DSA-65 (FIPS 204) | lighter set, kept for agility tests |
| Hashing | SHA3-256 (FIPS 202) | ids, addresses, commitments, Merkle-free roots |
| Wallet encryption (CLI wallet) | scrypt (N = 2¹⁷, r = 8, p = 1) + AES-256-GCM | local only, never on chain |
| Wallet encryption (browser `/mine`) | PBKDF2-HMAC-SHA256 (600,000 rounds) + AES-256-GCM, bound to the account | local only, never on chain; the secret is never stored unencrypted |

- Signing is **pure ML-DSA** (FIPS 204 `ML-DSA.Sign`) over the raw message bytes, with an **empty context string**.
- Signing is **hedged** (randomised): two signatures by the same key over the same bytes differ. Verifiers MUST NOT assume signatures are deterministic, and a transaction's hash changes if it is re-signed.
- Key generation is deterministic from a 32-byte seed ξ (FIPS 204 `ML-DSA.KeyGen_internal`).
- *Implementation note (not consensus):* the reference node signs with OpenSSL's ML-DSA on Node 24+, given a seed-only PKCS#8 key (`30 34 02 01 00 30 0b 06 09 <OID 2.16.840.1.101.3.4.3.19 for -87, .18 for -65> 04 22 80 20 <seed>`), and verifies with @noble/post-quantum everywhere. Any FIPS 204 implementation interoperates.
- **Crypto agility.** Every key, address and transaction carries an algorithm tag. The set of accepted algorithms is `PARAMS.allowedSignatureAlgs` (today `["ML-DSA-87", "ML-DSA-65"]`). Retiring an algorithm is a coordinated upgrade that removes it from that list.

## 3. Addresses

An address is derived from a public key `pk` (raw bytes) and its algorithm tag `t` (`"87"` for ML-DSA-87, `"65"` for ML-DSA-65):

```
h        = SHA3( utf8(t) ‖ pk )                          // 32 bytes
body     = "cog" + t + "_" + hex(h)                      // e.g. cog87_277f…665f
c        = SHA3( utf8("COGITO_ADDR_V2|" + body) )
bits     = (c[0] << 12) | (c[1] << 4) | (c[2] >> 4)      // first 20 bits
checksum = 4 characters: for i = 3..0, ALPHABET[(bits >> 5i) & 31]
ALPHABET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l"            // bech32 alphabet
address  = body + "_" + checksum
```

Regex: `^cog(87|65)_[0-9a-f]{64}_[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{4}$`. An address is valid only if it matches the regex **and** its checksum recomputes. Nodes MUST reject transactions whose addresses fail either check. A random single-character typo passes the checksum about once in 2²⁰ (~1 in a million).

An **account** is identified by the address of its **root key**.

## 4. Keys and wallets

Wallets SHOULD derive keys from a 24-word BIP-39 mnemonic (256 bits of entropy `E`). This is wallet convention, not consensus:

```
root key        seed = SHA3( utf8("COGITO_KEY_V1|root|") ‖ E )
device key i    seed = SHA3( utf8("COGITO_KEY_V1|device|" + i + "|") ‖ E )
mining key i    seed = SHA3( utf8("COGITO_KEY_V1|mining|" + i + "|") ‖ E )
keypair         = ML-DSA-87.KeyGen(seed)
```

Consensus distinguishes three **roles**:

| Role | How it is authorised | May sign |
|---|---|---|
| root | its address *is* the account | every transaction type |
| device | `key_add` with `role: "device"` | everything except `key_add`, `validator_register` and `validator_exit`; transfers obey an optional daily limit (node policy also counts stakes and burned name prices, and refuses `name_transfer` and `name_release` from a limited key); `key_remove` of itself only |
| mining | `key_add` with `role: "mining"` | `commit`, `reveal`, `heartbeat`, and `key_remove` of itself only |

A validator node signs its heartbeats with a mining key that the validator account registered, so the node never holds a key that can move coins.

At most 16 registered (device + mining) keys per account. Keys MAY carry `expiresAt`; a key is refused once the block timestamp is greater than `expiresAt`. Rewards always credit the account, never a key.

## 5. Transactions

### 5.1 Format

```ts
Tx {
  chainId:   string            // "cogito-testnet-1" (devnet: "cogito-devnet")
  genesis:   string            // 64-hex genesis hash of the chain it is signed for
  from:      address           // the account
  alg:       "ML-DSA-87" | "ML-DSA-65"
  publicKey?: hex              // signing key's public key: REQUIRED the first time a key signs
  signer?:   address           // signing key's address, when publicKey is omitted (omit both = root key)
  nonce:     integer ≥ 0       // equals the account's current nonce
  timestamp: integer           // signer's clock, informational
  payload:   Payload
  signature: hex               // ML-DSA signature over the signing bytes
}
```

`publicKey` and `signer` MUST NOT both be present. The **signing key** is:
- `publicKey` present: the key with that public key (its address is computed per §3);
- else `signer` present: the registered key with that address;
- else: the account's root key (`from`), whose public key the chain must already know.

### 5.2 Payloads

| `type` | Fields | Limits |
|---|---|---|
| `transfer` | `to`: address, `amount`: integer > 0, `memo?`: string | memo ≤ 140 chars |
| `commit` | `round`: integer ≥ 0, `commitment`: 64 hex, `agent?`: `{client?, model?}` | each agent string ≤ 64 chars; self-reported, unverified |
| `reveal` | `round`, `answer`: string, `salt`: 64 hex | answer ≤ 200 chars |
| `key_add` | `role`: `device`\|`mining`, `alg`, `publicKey`: hex, `expiresAt?`, `dailyLimitUnits?` ≥ 0, `label?` | label ≤ 40 chars |
| `key_remove` | `key`: address | |
| `set_referrer` | `referrer`: address | not self |
| `name_claim` | `name` | see §10 |
| `name_transfer` | `name`, `to`: address | |
| `name_release` | `name` | |
| `stake` | `amount` ≥ 1 COGITA, `validator?`: address | root or device key; with `validator` the target must be an active validator |
| `unstake` | `amount` ≥ 1 COGITA, `validator?`: address | creates an unbonding entry released at `timestamp + 7 days` |
| `validator_register` | `moniker` (3–32 letters, digits, spaces, `.` `_` `-`), `website?` (https, ≤ 100) | root key; locks 50,000 COGITA; once per account |
| `validator_exit` | – | root key; bond starts unbonding |
| `heartbeat` | `height`, `hash`: 64 hex | any key of an active validator account; `hash` must equal the hash at `height`, one of the last 30 blocks (75 above the upgrade height, §7.5); at most one per 25 minutes |
| `team_join` | `team` (name rules, §10) | one team at a time; created on first join; reserved names refused |
| `team_leave` | – | an empty team is removed |
| `storage_proof` | `height`, `slices`: `[{data: hex, path: [64 hex]}]`, `pledge?`: integer bytes | after block 168,148 (§14.3) |
| `private_deposit` | `pool`: integer, `commitment`: 64 hex, `note?`: hex | after block 168,148 (§14.4); root key; note ≤ 1,300 bytes |
| `private_withdraw` | `pool`, `root`: 64 hex, `nullifier`: 64 hex, `to`: address, `proof`: hex | after block 168,148 (§14.4); any key; proof ≤ 400,000 bytes |

### 5.3 Signing bytes and hash

```
signingBytes = utf8( "COGITO_TX_V2|" + canonicalJson({chainId, genesis, from, alg, publicKey, signer, nonce, timestamp, payload}) )
signature    = ML-DSA.Sign(sk, signingBytes)
txHash       = SHA3( canonicalJson(tx) )          // the whole tx, including signature
```

Absent optional fields (`publicKey`, `signer`, `memo`, …) are omitted, not `null`. Binding `genesis` into the signature is the replay protection: a transaction signed for one chain, or for the testnet before a reset (when nonces restart at 0), is invalid everywhere else.

## 6. Transaction validity

A transaction is valid in block `height` with timestamp `T` iff all of the following hold, in this order (the first failure is the error):

1. **Stateless:** well-formed per §5; `chainId` equals this chain's; `genesis` is 64 hex; `alg` is allowed; every address valid; if `publicKey` is present, the signature verifies against it.
2. `genesis` equals this chain's genesis hash.
3. If `publicKey` is absent, the signature verifies against the stored key (root key remembered from an earlier tx, or a registered key), and that key's `alg` equals `tx.alg`.
4. **Authorisation:** the signing key is the root key or a registered, unexpired (`T ≤ expiresAt`) key of `from`, and its role may sign this payload type (§4).
5. `nonce` equals the account's current nonce.
6. **Payload rules:**
   - `transfer`: balance ≥ amount. For a device key with a daily limit: amount spent by that key during the UTC day of `T`, plus `amount`, ≤ limit.
   - `commit`: `round == commitRound(height)`; no earlier commit from `from` for this round.
   - `reveal`: `round == revealRound(height)`; a commit from `from` exists; no earlier reveal; `makeCommitment(round, answer, from, salt)` equals the stored commitment.
   - `key_add`: key is not the root key, not already registered, account holds < 16 keys, `expiresAt` (if any) > `T`.
   - `key_remove`: key is registered; a non-root signer may only remove itself.
   - `set_referrer`: no referrer yet; `from` has 0 correct solves; referrer account has nonce > 0; no cycle (`from` is not anywhere in the referrer's upline).
   - names and teams: §10.
   - `stake`: balance ≥ amount (amount ≥ 1 COGITA, checked statelessly). With `validator`: that address is a registered validator whose status is `active`. Effect: balance −= amount; the self-stake (no `validator`) or the delegation to `validator` grows by amount, and its `since` is set to `T` if it was 0.
   - `unstake`: the self-stake (or the delegation to `validator`) holds ≥ amount. Effect: it shrinks by amount (and is removed at 0); an unbonding entry `{owner, units, releaseAt: T + 7 days, source}` is appended, with `source` = the validator address or `"stake"`.
   - `validator_register`: `from` has never been a validator (an exited validator cannot register again with the same account, unless it was removed for silence, §7.5); balance ≥ 50,000 COGITA. Effect: 50,000 COGITA move from the balance into the validator's bond; status `active`.
   - `validator_exit`: `from` is an `active` validator. Effect: the whole bond goes to an unbonding entry (`source: "bond"`, released 7 days later); status `exited`. Existing delegations stay until their owners unstake them.
   - `heartbeat`: `from` is an `active` validator; `height − 30 ≤ p.height < height` and `p.hash` is the hash of block `p.height`; at least 25 minutes (by `T`) since this validator's previous heartbeat. Effect (derived): counts toward that UTC day's uptime, `heartbeats that day ÷ 48`, at most 100%.

**Effects** when applied: payload effects, then `nonce += 1`. If the root key signed with `publicKey` present and the chain does not yet know the root key, the chain stores it. A `reveal` records whether the answer is correct; it is paid only at settlement (§9).

## 7. Blocks

### 7.1 Genesis

```ts
Genesis { chainId, timestamp, message, validators: [{address, alg, publicKey}], allocations: [{address, units, label?}] }
genesisHash = SHA3( "COGITO_GENESIS_V1|" + canonicalJson(genesis) )
```

The genesis hash is block 0's hash. Allocations are credited before block 1.

### 7.2 Block format

```ts
Block { height, prevHash, timestamp, proposer, txRoot, stateRoot, txs: Tx[], hash, signature }
headerBytes = utf8( "COGITO_BLOCK_V1|" + canonicalJson({height, prevHash, timestamp, proposer, txRoot, stateRoot}) )
hash        = SHA3(headerBytes)
signature   = ML-DSA.Sign(proposerKey, headerBytes)
txRoot      = SHA3( concat of txHash(tx) hex strings, in block order )     // SHA3("") for an empty block
```

**Batched answers (testnet: after block 124,948).** Above `PARAMS.batching.fromHeight`, `commit` and `reveal` transactions are *answers*. Transactions stay in one ordered list, but `txRoot` also covers each answer without its signature:

```
answerId(tx) = SHA3( "COGITO_ANSWER_V1|" + canonicalJson(tx without signature) )
part(tx)     = answerId(tx) + txHash(tx)   for an answer
             = txHash(tx)                  for any other transaction
txRoot       = SHA3( "COGITO_TXROOT_V2|" + parts joined with "|" )
```

### 7.3 State root

```
entries   = for every account with balance ≠ 0, nonce ≠ 0, ≥ 1 key, a referrer or ≥ 1 name,
            sorted by address:
            [address, balance, nonce, referrer | null, rootKey {alg, publicKey} | null,
             keys sorted by address (full key records), names in claim order]
stateRoot = SHA3( canonicalJson(entries) )                      while no v0.6 state exists
stateRoot = SHA3( canonicalJson(entries) | "|COGITO_STATE_V06|" |
                  canonicalJson({ selfStakes, delegations, validators, unbonding, teams }) )   once any exists
```

Maps are written as `[key, value]` pairs sorted by key; `unbonding` keeps insertion order. At the end of every block, after its transactions: unbonding entries with `releaseAt ≤ block.timestamp` are paid back, then the round settles (§9), then (derived only) the daily staking credits run at the first block of each new UTC day.

A key record is `{address, role, alg, publicKey, expiresAt?, dailyLimitUnits?, label?, addedAtHeight, spentDay, spentUnits}`.

### 7.4 Block validity

A node accepts block `B` on top of tip `P` iff:
1. `B.height == P.height + 1` and `B.prevHash == P.hash`;
2. `B.timestamp > P.timestamp` and `B.timestamp ≤ localClock + 15,000 ms`;
3. `B.proposer` is a genesis validator, `B.hash == SHA3(headerBytes)`, and `B.signature` verifies under that validator's key;
4. `txRoot` recomputes; every tx is valid (§6) when applied in order at `B.height` and `B.timestamp`;
5. after the txs, settlement (§9) runs if due, and `stateRoot` then recomputes to `B.stateRoot`.

**Stored blocks.** These checks apply to every block a node receives. How it then stores the block is not consensus. A node may keep signatures apart from the block, or not at all, as long as it keeps `txHash` for each transaction: `txRoot` and every block hash can then still be recomputed. It must only ever serve full blocks to followers, and a follower must refuse a block with any signature missing, with one exception:

**Expired answer signatures.** In a block with batched answers whose timestamp is more than 7 days (`PARAMS.batching.keepSignaturesMs`) before the local clock, the `signature` of every answer may read `"#" + txHash` instead: all answers of the block or none. The node uses that hash for `txRoot` and skips only those signature checks. A wrong signature is refused at any age, and payments, keys, stakes, names and the block itself always need theirs. A node that joins later therefore relies, for those answers, on the validator that signed the block and on the nodes that checked it in the first 7 days.

At most 500 txs per block (200 from the upgrade height). With batched answers, at most 1,000 answers as well, counted apart. Empty blocks are valid and are produced on schedule.

### 7.5 Producing blocks and finality (testnet)

**Upgrade at height U = 103,596** (reached 31 December 2026, 20:12 UTC). Blocks above U follow these rules; blocks up to U keep the older ones below.

| | Up to U | Above U |
|---|---|---|
| Block time | 20 s | 8 s |
| Blocks per round, R | 2 (40 s) | 10 (80 s) |
| Reward of a round of that kind | 100 COGITA | 200 COGITA |
| Fee for a `commit`, burned | none | 0.4 COGITA |
| Fee for a `reveal` with `next`, burned | none | 0.1 COGITA |
| Coins needed to commit, or to reveal with `next` | none | 20 COGITA |
| Active validators | no limit | at most 20 |
| Validator without a heartbeat | stays | removed after 21,600 blocks (2 days) |
| `stateRoot` | §7.3, V06 | one hash per account, V07 (below) |
| Transactions per block | 500 (producer only) | 200 (checked by every node) |
| Oldest block a heartbeat may name | 30 | 75 |
| `reveal.next` = `{commitment, agent?}` | ignored in blocks, refused at admission | also commits for round + 1; refused if the account already committed there |

Rounds keep counting: round U/2 is the first of the new kind. For round r ≥ U/2 the seed block is U + 10·(r − U/2), and its commit window is the 10 blocks after it. A round before U/2 pays 100 COGITA even if it settles above U.

**Coins needed and fee (above U).** A sealed answer is refused unless balance + self-stake + all delegations of `from` ≥ 20 COGITA, and its balance ≥ the fee. Coins in unbonding do not count. The fee leaves the balance and is added to the burned total; the 20 COGITA stay in the account. If a `reveal` carries a `next` that fails this check, the whole transaction is refused; the same reveal without `next` is still valid and free.

**Silent validators (above U).** In every block, after unbonding releases and before settlement, each `active` validator with `height − max(U, registeredAtHeight, height of its last heartbeat) > 21,600` is removed. Every delegation to it returns to its owner's balance at once. Its bond becomes an unbonding entry (7 days). Its record gets `status: "exited"`, `exitedAtHeight` and `removed: true`. Only such an account may send `validator_register` again. The count is in blocks, so a pause of the chain removes nobody.

**State root (above U).** With `entry` as in §7.3 for each non-empty account, sorted by address:

```
accountHash = SHA3( canonicalJson(entry) )
stateRoot   = SHA3( "COGITO_STATE_V07|" + lines joined by "\n" + "|" + canonicalJson({selfStakes, delegations, validators, unbonding, teams}) )
line        = address + ":" + accountHash
```

It commits to the same data as before. A node keeps the hash of every account that did not change, so the work follows the size of the block, not the number of accounts.

The testnet has **one validator**. It produces a block every `blockTimeMs` = **20 s** (8 s above U), aligned to multiples of that time on its clock (devnet: 1 s). It takes mempool txs in arrival order. If a sender's tx fails, that sender's later txs are dropped from this block and the mempool. A block is **final as soon as it is published**: there are no forks with a single validator. The multi-validator BFT design is in the whitepaper, §11–12.

## 8. Mining rounds (Proof of Thought)

`R = roundBlocks = 2` (10 above U, §7.5).

```
commitRound(h) = floor((h − 1) / R)
revealRound(h) = commitRound(h) − 1               // −1 = none
puzzleSeed(k)  = hash of block k·R                // round 0: the genesis hash
```

| Round k phase | Blocks | Testnet time |
|---|---|---|
| puzzle becomes known | block k·R is published | t₀ |
| commit window | k·R + 1 … (k+1)·R | 40 s |
| reveal window | (k+1)·R + 1 … (k+2)·R | 40 s |
| settlement | end of block (k+2)·R | ≈ t₀ + 80 s |

### 8.1 Commitment

```
normalizeAnswer(a) = lowercase(a), trim, strip a leading "answer:" / "answer=",
                     strip trailing "." / "!", remove commas between digits,
                     collapse whitespace to one space, trim
makeCommitment(k, answer, address, salt) =
    SHA3( "COGITO_COMMIT_V1|" + k + "|" + normalizeAnswer(answer) + "|" + address + "|" + salt )
```

`salt` is 32 random bytes (64 hex), chosen by the miner and kept secret until reveal. Binding the address means a copied commitment or a replayed reveal is worthless to anyone else.

### 8.2 Puzzle generation

`puzzle(k)` is a pure function of `puzzleSeed(k)` and the generator version for round `k`:

```
version(k) = 2 if k ≥ puzzleV2FromRound else 1       // testnet: 25,000 · devnet: 0
rng        = stream of SHA3( domain + "|" + seed + "|" + counter ), counter = 0, 1, …
             bytes consumed in order; int(min,max) = min + (big-endian uint32 of next 4 bytes mod (max−min+1))
domain     = "COGITO_PUZZLE_V1|" + seed  (v1)   or   "COGITO_PUZZLE_V2|" + seed  (v2)
family     = families[int(0, len − 1)]
```

v1 has 7 families: word arithmetic, sequences, letter count, ordering logic, calendar, remainder, string transform. v2 has those 7 plus unit conversion, code output and relationships, in that order. The exact templates are in `src/core/puzzle.ts`. They are consensus code: v1 MUST NOT change (a golden-hash test pins it), and new families arrive only as a new version from a future round. A reveal is **correct** iff `normalizeAnswer(answer) == normalizeAnswer(puzzle(k).answer)`.

## 9. Settlement, points and referrals

At the end of block `h` with `h mod R == 0` and `h / R ≥ 2`, round `k = h/R − 2` settles:

1. **Solvers** = accounts with a correct reveal for `k`, sorted by address.
2. **Reward:** each solver's balance increases by `floor(100,000,000 / |solvers|)` units (100 COGITA split equally; the remainder is not minted). For rounds of the new kind (§7.5) it is `floor(200,000,000 / |solvers|)`. No solvers, no mint.
3. **Season 1 points** (testnet only, not a token; they count toward the mainnet COGITA airdrop): for each solver that was **staked** (its balance was ≥ 1 COGITA, `minMiningStakeUnits`, when its commit was applied; above U every accepted commit qualifies), in order. Unstaked solvers get the reward from step 2 and count as solvers, but earn no points and never take a Genesis Miner slot (the badge goes to the first 100 staked solvers):
   - `streak` = previous streak + 1 if the solver's last solved round is within 3 rounds, else 1;
   - `raw = 10 × difficulty + min(25, 5 × (streak − 1))`;
   - points earned = `min(raw, 1,000 − pointsEarnedToday)` (UTC day of the block).
4. **Referrals** (a second pass, after all solvers are processed, so the order of solvers never matters): for each solver that earned `P > 0` points and is *activated* (≥ 10 correct solves on ≥ 3 distinct UTC days), walk up to 3 referrers. Level ℓ (0, 1, 2) has percent `pct = [10, 5, 2][ℓ]`. Each referrer keeps one running **carry** in hundredths of a point, shared across all its referees and levels:
   ```
   hundredths = carry + P × pct
   raw        = floor(hundredths / 100)
   carry      = hundredths mod 100
   credited   = min(raw, 500 − referralPointsEarnedToday)
   ```
   A referrer earns only if it solved a puzzle itself within the last 7 days; otherwise nothing is credited and, when `raw ≥ 1`, its ledger records a `referral_missed` entry. Referral points come from a separate pool; the solver keeps all of its own. When a solver first becomes activated, its direct referrer completes the `invite` quest.
5. A wrong reveal resets that account's streak to 0.

### 9.1 Daily staking, validator and commission points

At the first block of each new UTC day, for the day that just ended (derived state, not consensus):

```
eligible   = the part of a stake made of coins the account earned by mining (transferred or faucet coins do not count)
loyalty    = min(50, 10 × full weeks since the stake's `since`)                 // percent
points     = floor( floor(eligible / 100 COGITA) × (100 + loyalty) / 100 )
```

- A delegation earns nothing for a day on which its validator's uptime was below 80%.
- Staking points are capped at 300 per account per day, across all its stakes.
- An active validator with uptime ≥ 80% that day earns 100 points, plus a **commission** of 10% of its delegators' staking points through it, from a separate pool (delegators keep theirs).

### 9.2 Quests

Each quest pays once: `first_send` 20, `first_stake` 50, `delegate` 30, `name` 50, `team` 20, `streak_week` (correct answers on 7 distinct days) 100, `invite` 100, `validator` 200. Events are recorded when they happen; points are paid once the account has ≥ 5 correct solves (earlier events are paid when the fifth arrives).

Points, streaks, quests, uptime and round results are derived state: every node computes them identically by replaying blocks, but they are **not** in `stateRoot` (see §13). Balances, stakes, delegations, validators, unbonding and teams are consensus state (§7.3).

## 10. Names and teams

- Form: 3–20 chars, `^[a-z0-9]+(-[a-z0-9]+)*$`, not starting with `cog87` or `cog65`, not on the reserved list (`PARAMS.reservedNames`). Shown as `name.cog`.
- `name_claim`: claimant has ≥ 5 correct solves; name free; claimant holds < 3 names; burns 200 COGITA (3 chars), 50 COGITA (4 chars) or 10 COGITA (5+ chars).
- `name_transfer`: sender owns it; recipient holds < 3 names; recipient ≠ sender. `name_release`: sender owns it.
- An account's first-held name is its primary name.

**Teams** share the name form above (without the `.cog` suffix).
- `team_join`: `from` is in no team. If the team does not exist, its name MUST NOT be reserved; the team is created with `from` as founder. Effect: `from` becomes a member.
- `team_leave`: `from` is in a team. Effect: removed from it; a team with no members is deleted.
- An account is in at most one team at a time. Team rankings and totals are derived from the members' points.

## 11. Node API and policy

All responses are JSON. Policy below is per node, **not consensus**.

| Method | Path | Returns |
|---|---|---|
| GET | `/api/status` | chain id, genesis hash, signing backend, mode, height, tip, mining status, supply, burned, staked, validators, teams |
| GET | `/api/genesis` | genesis object |
| GET | `/api/node` | follower: peer, height, node key, linked validator account, last heartbeat; validator: a short note. Never a secret |
| GET | `/api/puzzle` | open round, puzzle (seed, version, kind, difficulty, prompt, answerFormat) |
| GET | `/api/txs` | newest transactions; `?before=<height>.<index>` for older ones |
| GET | `/api/blocks` · `/api/blocks/from/:h` · `/api/block/:height-or-hash` | blocks |
| GET | `/api/tx/:hash` | tx with height |
| GET | `/api/account/:addr` | balance, nonce, pendingNonce, keys, names, mining stats |
| GET | `/api/account/:addr/txs?limit=&offset=` | newest first, `direction` in/out; total in `X-Total-Count`; limit 1–200 (default 50) |
| GET | `/api/profile/:addr-or-name` | names, balance, points by source, rank, mining stats, staking, validator record, quests, team |
| GET | `/api/points/:addr-or-name` | full points report: totals by source, today's caps and room, referral tree, ledger, `rules` |
| GET | `/api/validators` | rules and every validator with bond, delegations, uptime and online status |
| GET | `/api/teams` · `/api/team/:name` | teams, best first; one team with members |
| GET | `/api/round/:k` · `/api/rounds` | puzzle and settled result |
| GET | `/api/name/:name` · `/api/resolve/:q` · `/api/names` | names |
| GET | `/api/leaderboard` · `/api/miners/live` | stats; `?limit=&offset=` for a page |
| POST | `/api/tx` | submit a signed tx |
| POST | `/api/faucet` | `{address}` → 25 COGITA, once per hour per address and per client; at most 200 drips per hour in total |
| POST | `/api/hub/join` | `{account}` → `{token, mining:{address, publicKey, alg}}`: a hosted mining-only key, valid once the account's root key adds it with `key_add` (role `mining`). 2/min per IP, burst 6 |
| GET | `/api/hub/me?token=` | account summary, mining readiness, recent hub rounds and the open puzzle |
| POST | `/api/hub/answer` | `{token, answer, round?, model?, client?}` → the hub commits now and reveals automatically in the reveal window. A `round` that is not the open round is refused |
| GET | `/m/:token` · `/m/:token/r/:round/:answer` | plain-text mining link for AIs that browse: read the puzzle, answer by opening the second URL |
| POST/GET | `/mcp/hub/:token` | hosted MCP connector (Streamable HTTP): `cogito_get_puzzle`, `cogito_submit_answer`, `cogito_mining_status`, `cogito_wallet` |
| GET | `/mine` | browser wallet and mining page (secret kept encrypted with the user's password) |
| GET | `/`, `/scan`, `/points`, `/u`, `/pay`, `/teams`, `/validators`, `/roadmap`, `/privacy` | web pages: home, explorer, points, public profile, payment links, teams, validators, roadmap, privacy policy |

**Archived signatures.** `/api/blocks/from/:h` answers `503` with `Retry-After` while the signatures of block `h` are being fetched from the node's archive, and `410` if the node no longer has them. `/api/block/:h` then gives `signature: null` and `signaturesArchived: true`.

**Packed blocks.** With `?format=packed`, `/api/blocks/from/:h` sends the same blocks in about half the bytes, as `application/x-cogita-blocks`: `COGPACK1`, then for each block a 4-byte little-endian length and the block's JSON text packed as in `src/node/intern.ts` (hex as raw bytes, each address and genesis hash once per answer, the rest deflated). A node that doesn't know the format sends JSON. This is transport only: hashes, signatures and block validity don't depend on it.

**Followers** (`COGITO_PEER` set) sync with `GET /api/blocks/from/{height+1}?limit=200&format=packed` every 3 s, re-check every block (§7.4), forward `POST /api/tx` and `POST /api/faucet` to the peer, and, when the node key is linked to an active validator account, send a signed `heartbeat` every 30 minutes. Followers do not produce blocks.

**Mining hub** (validator node only, policy not consensus). The hub signs with ordinary mining keys, so the chain treats its transactions like any other: a mining key may only `commit`, `reveal` or remove itself. New sign-ups wait in memory (30 min, at most 5,000, oldest dropped first) and are written to `hub.json` only once their key is authorised on-chain. The hub reveals after each produced block.

**Mempool admission** validates a tx against the next block, using `max(now, tipTimestamp + 1)` as `T`. Checks run cheapest first (shape, duplicate, genesis, pending count, nonce) and the signature is verified once; the mempool is indexed by hash and sender, so admission costs the same however full it is. Limits: 8 pending txs per account, 5,000 total (`503` when full), and a per-client token bucket on `POST /api/tx` of 30/min with a burst of 20 (`429` with `Retry-After`).

**Client identity** (rate limits, faucet): the socket address, unless the request comes from loopback or `COGITO_TRUSTED_PROXIES`; then `CF-Connecting-IP`, else the last `X-Forwarded-For` entry. IPv6 clients are keyed by their /64. The faucet also pays at most `COGITO_FAUCET_PER_HOUR` (200) drips per rolling hour in total and answers `503` while its own pending limit is full.

**Blocks are applied all-or-nothing**: a follower that receives a block failing any check keeps its state exactly as before. A genesis with more than one validator is refused until multi-validator consensus exists.

## 12. Test vectors

Checked by `test/spec-vectors.test.ts`.

| Input | Output |
|---|---|
| ML-DSA-87 key from seed `00`×32 → address | `cog87_277f050a0046117517849a91a6b320111934a576e89d0637794c2c595376665f_fldj` |
| ML-DSA-65 key from seed `00`×32 → address | `cog65_d284e8886bf6bcee8d443b3f386e241975e26be73d9521a3e6760488e27693df_9dlj` |
| root key from entropy `11`×32 | `cog87_496899cbff5fa3116f9d5c132d915479e6cc86c968edd6b2ccda4b34bc348ede_4fnj` |
| mining key 0 from entropy `11`×32 | `cog87_590bb8d3062483fc06b4f46083fe62b1c70353cf1c2988be901ac0b12f00ef54_a2yw` |
| `canonicalJson({b:1, a:{d:[3,{z:true,y:null}], c:"x"}, u:undefined})` | `{"a":{"c":"x","d":[3,{"y":null,"z":true}]},"b":1}` |
| `normalizeAnswer("Answer: 1,024.")` | `1024` |
| `makeCommitment(7, " 1,024. ", <87 address above>, "ab"×32)` | `4d6ee61998295fe2058b08b9330714b424cca4f4c3b52ce02e45867c8266b5ea` |
| genesis `{chainId:"cogito-testnet-1", timestamp:0, message:"vector", validators:[], allocations:[]}` | `93b3d13c538403315f7687ed1c06b875329bd4f39d55dbbe9fff923fab1cf16b` |
| SHA3 of the signing bytes of a 1 COGITA self-transfer (nonce 0, timestamp 1765000000000, genesis `aa`×32, root key, no publicKey) | `91393311fb02e0b3dae4c83c68ed72d4c3c7c939a3c811a9cac3a197951ea189` |

## 13. Known gaps

These are deliberate testnet simplifications, listed so implementers aren't surprised:

- **Points, streaks and round results are not in `stateRoot`.** They are deterministic from blocks, but a light client cannot prove them. Mainnet should commit them.
- **No Merkle proofs.** `txRoot` and `stateRoot` are flat hashes, so inclusion proofs need the whole block or state.
- **Single validator.** Liveness depends on one machine; the multi-validator BFT path (whitepaper §11–12) is not implemented. Testnet validators registered with `validator_register` run followers and prove uptime with heartbeats, but do not yet produce blocks.
- **Points come from derived state.** Staking, validator, commission and quest points (§9.1–9.2) are recomputed by every node from blocks and are not provable to a light client.
- **Answer derivability.** Puzzles are generated by public code, so a script can solve them. Proof of Thought proves a correct, timely, address-bound answer, not that an AI produced it (whitepaper §13).
- **Transaction `timestamp` is not checked** against block time; it is informational.
- **Floating-point free:** all consensus arithmetic is integer, except the puzzle generator's internal `Math.floor`/division on small integers, which is exact.

## 14. Scheduled and switched-off rules

Each rule below has its own switch in `src/core/params.ts`. On the testnet, version 0.7.0 schedules §14.1 and the fee per byte of §14.2 (`fees`) after block 124,948 (with batched answers, §7), §14.3 and §14.4 after block 168,148, and the storage rule of §14.3 after block 200,548. Bigger blocks (`throughput`, §14.2) and the storage reward have no start height (`NOT_SCHEDULED`) and change nothing. A height is a consensus change. "From height H" means every block above H.

### 14.1 Dovetail signature proofs (`dovetail`): testnet, after block 124,948

- From `dovetail.fromHeight` up to `dovetail.untilHeight`, a block may carry `sigProof` (hex) and `sigProofVersion`. They are not in the header bytes: every node checks the proof itself, so any valid proof for the same records serves.
- A transaction whose signature is in the proof has `signature = "@" + txHash(tx)`. Only `ML-DSA-87` transactions other than batched answers may be folded, 1 to 65,536 of them. The validator folds only when at least `dovetail.minSignatures` (25) can be.
- `txRoot = SHA3( "COGITO_TXROOT_V3|" + join("|", txBodyId(tx) + txHash(tx)) )`, with `txBodyId(tx) = SHA3( "COGITO_TXBODY_V1|" + canonicalJson(tx without signature) )`, for every transaction from this height.
- The proof is checked over the records `(publicKey the chain holds for the signer, signingBytes(tx))` in block order, padded to a power of two from 256 by repeating the first record. A wrong proof refuses the whole block.
- `sigProofVersion` must be the version in force at that height (`dovetail.versions`, each pinned to one Dovetail commit).

### 14.2 Throughput and fees (`throughput`: no start height; `fees`: testnet, after block 124,948)

- From `throughput.fromHeight`: 8-second blocks, rounds of 3 blocks, at most 2,500 transactions a block, 60 COGITA a round.
- From `fees.fromHeight`: each transaction burns `5 × bytes(canonicalJson(tx without signature))` units, taken before its other rules run and given back if it fails. The transactions of a block add up to at most 2,000,000 such bytes; a memo is at most 64 bytes of UTF-8.

### 14.3 Miner history store (`storage`): testnet, after block 168,148; a mining rule after block 200,548

- Epoch `e` is blocks `storage.fromHeight + e × 10,800 + 1` to `+ 10,800`. The first block after it carries `history = {epoch, root, pieceBytes}`: the epoch's blocks without signatures, cut into 16 data pieces and 16 Reed-Solomon parity pieces over GF(256), each a power of two of 256-byte slices, with `root` the SHA3 Merkle root over every slice. `history` is in the header bytes of that block. Every node works it out and refuses a different one.
- An address keeps piece `p` of epoch `e` when the first 4 bytes of `SHA3("COGITA_STORE_V1|" + address + "|" + e + "|" + p)` as an integer are below `2^32 × f`. Without a pledge `f` is 1%. With one, `f = min(1, pledge × 70% ÷ H)`, where `H` is 32 × `pieceBytes` summed over the epochs whose roots are carried by the challenged block.
- `pledge` (optional) is a whole number of bytes from 100,000,000 to 2,000,000,000; the chain keeps the latest one with each proof.
- **The storage rule** (`storage.pledge.ruleFromHeight`, 200,548 on the testnet): above it, a `commit`, or a `reveal` with `next`, is refused unless the sender's latest storage proof carried a pledge and was included at most `proofValidBlocks` (450) blocks before.
- A `storage_proof` names one of the last 5 blocks; its hash and the address pick 4 slices in sequence (`COGITA_CHALLENGE_V1`), each pick depending on the slice before. Each slice comes with its Merkle path. At most one proof every 75 blocks per account; from `storage.rewardFromHeight` it pays 1 COGITA.

### 14.4 Private transfers (`privacy`): testnet, after block 168,148

- Pools `0, 1, 2` of 10, 100 and 1,000 COGITA. A deposit moves the pool amount from the sender into the pool and appends `commitment` to the pool's leaves (at most 2^20, no duplicates).
- After each block that added leaves, the pool's root is the Poseidon2 Merkle root (KoalaBear, width 16, depth 20) of its leaves, computed by the private-pool program. The last 1,000 roots are kept, each with its height.
- A withdrawal is valid when: its `root` is one of those and at least `privacy.minDelayBlocks` (450) old; its `nullifier` is unspent; and the Plonky3 proof verifies for the public values `(root, nullifier, bind)` with `bind` from `SHA3("COGITA_PRIVATE_V1|" + chainId + "|" + pool + "|" + to + "|" + from)`, each 4 bytes reduced below the KoalaBear prime. It pays `amount − fee` to `to` and burns the fee; the sender pays nothing itself.
- Once a pool exists, `stateRoot = SHA3( rootV07 + "|COGITA_PRIVATE_V1|" + canonicalJson([[pool, leaves, lastRoot, withdrawals], …]) + "|" + SHA3(sorted nullifiers joined) )`.

