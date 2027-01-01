# 3. Cryptography and keys

This chapter covers everything that involves a secret or a signature: the signature scheme, hashing, how messages are made unambiguous, addresses, the 24 recovery words, key roles, and how keys are stored by the wallet, the browser and the node.

Code: `src/core/crypto.ts`, `src/core/keys.ts`, `src/core/native-mldsa.ts`, `src/wallet/client.ts`, `src/node/keystore.ts`.

## Signature scheme: ML-DSA

Cogita Chain uses **ML-DSA** (Module-Lattice Digital Signature Algorithm, NIST FIPS 204, formerly CRYSTALS-Dilithium). It is designed to stay secure against attackers with large quantum computers.

| Algorithm | Status on the chain | Public key | Signature |
|---|---|---|---|
| `ML-DSA-87` | **Default.** Every key the software creates uses it. | 2,592 bytes | 4,627 bytes |
| `ML-DSA-65` | Accepted (listed in `PARAMS.allowedSignatureAlgs`) | 1,952 bytes | 3,309 bytes |

Every ML-DSA key pair is generated from a **32-byte seed** (`keyPairFromSeed`). Wallets store seeds (or the entropy they are derived from), never the expanded secret key.

**Crypto agility.** The algorithm is part of every address (`cog87_…` or `cog65_…`) and every transaction (`alg`). `PARAMS.allowedSignatureAlgs` decides which algorithms the chain accepts. Removing one from the list makes every transaction signed with it invalid (`signature algorithm not allowed`), which is how a weakened algorithm would be retired. A test (`retired signature algorithms are rejected`) checks this.

### Signing backends

```mermaid
flowchart LR
  S["sign(alg, secretKey, msg)"] --> Q{"Native backend<br/>enabled?"}
  Q -- yes --> O["OpenSSL in Node 24+<br/>(constant-time, hardened)"]
  Q -- no --> N["@noble/post-quantum<br/>(pure JavaScript)"]
  V["verify(alg, publicKey, msg, sig)"] --> N
```

- **Verification** uses OpenSSL too where Node has it (about 4,000 ML-DSA-87 signatures a second on one core, against 2,500 with `@noble/post-quantum`). Every node must accept the same signatures, so a refusal always comes from `@noble/post-quantum`, and tests compare the two on malformed signatures. A follower checks incoming blocks on all its cores (`src/node/signature-workers.ts`).
- **Signing** uses OpenSSL when it is available and safe. On import, `native-mldsa.ts` checks whether the Node.js runtime offers ML-DSA, builds a seed-only PKCS#8 key, signs a test message, verifies it with the pure-JS code, and only then installs itself with `setMLDSABackend`. On older Node versions, or with `COGITO_CRYPTO=noble`, signing stays in pure JavaScript.
- Both backends produce keys and addresses that are byte-for-byte identical, so switching never changes an account.
- The node reports which one it uses in `GET /api/status` → `signing`.

## Hashing and canonical JSON

- All hashes are **SHA3-256** (`sha3Hex`), written as 64 lowercase hex characters.
- Structured data is serialised with **canonical JSON** (`canonicalJson`): object keys sorted, `undefined` fields left out, no extra whitespace. Two programs that build the same object always produce the same bytes, which is essential for signatures and hashes.

### Domain separation labels

Every signed or hashed message starts with a label naming its purpose and version. A signature or hash made for one purpose can never be valid for another.

| Label | Used for | Code |
|---|---|---|
| `COGITO_TX_V2\|` | Transaction signing bytes | `signingBytes` in `tx.ts` |
| `COGITO_BLOCK_V1\|` | Block header bytes (hashed and signed) | `headerBytes` in `chain.ts` |
| `COGITO_GENESIS_V1\|` | Genesis hash | `genesisHash` in `chain.ts` |
| `COGITO_COMMIT_V1\|` | Mining commitment | `makeCommitment` in `tx.ts` |
| `COGITO_ADDR_V2\|` | Address checksum | `addressChecksum` in `crypto.ts` |
| `COGITO_KEY_V1\|` | Key derivation from the 24 words | `deriveKey` in `keys.ts` |
| `COGITO_STATE_V06` | Separator for v0.6 state in the state root | `stateRoot` in `chain.ts` |
| `COGITO_PUZZLE_V1` / `V2` | Puzzle randomness | `puzzle.ts` |
| `COGITO_STATE_V07` | The per-account state root (from block 103,596) | `stateRootV07` in `chain.ts` |
| `COGITO_TXROOT_V3`, `COGITO_TXBODY_V1` | After block 124,948: `txRoot` over each transaction's body and signature hash, for blocks with Dovetail proofs | `computeTxRoot`, `txBodyId` |
| `COGITA_STORE_V1`, `COGITA_CHALLENGE_V1` | Switched off: which history pieces an account keeps, and the slices a storage proof must show | `history.ts` |
| `COGITA_PRIVATE_V1` | After block 168,148: what a private withdrawal's proof is bound to (chain, pool, recipient, sender) | `withdrawalBinding` in `private.ts` |
| `COGITA_VIEW_STREAM_V1`, `COGITA_VIEW_MAC_V1` | After block 168,148: encrypting a deposit's note for a viewing key | `sealForViewer` in `private.ts` |

## Proofs and encryption: scheduled and switched-off rules

Dovetail proofs start on the testnet after block 124,948 and private transfers after block 168,148; the history store has no start height yet ([Blocks and consensus](05-blocks-and-consensus.md#scheduled-and-switched-off-rules)). None uses elliptic curves or anything else a quantum computer breaks.

- **Dovetail** (a16z) folds many ML-DSA-87 signatures into one proof of about 110 KB. It is a hash-based proof system, run by the Rust program in `native/dovetail`, pinned to one commit ([Dovetail signature proofs](../DOVETAIL.md)).
- **Plonky3 STARKs** prove private withdrawals: one Poseidon2 permutation a row over the KoalaBear field, a depth-20 Merkle path, hiding FRI commitments for zero knowledge, and no lookup arguments. Run by `native/private`, pinned to one commit ([Private transfers](../PRIVATE-TRANSFERS.md)).
- **ML-KEM-768** (NIST FIPS 203) seals a deposit's note for a viewing key, with a SHAKE256 keystream and an HMAC-SHA3-256 tag.
- **Reed-Solomon** over GF(256) and a **SHA3-256 Merkle tree** make the history store's pieces and their root ([Miner history store](../HISTORY-STORE.md)).

## Addresses

An address names an account. It is derived from the account's **root public key**:

```text
cog87_<64 hex characters>_<4 checksum characters>
│  │   │                   └─ first 20 bits of SHA3-256("COGITO_ADDR_V2|" + everything before the last "_"),
│  │   │                      written with the bech32 alphabet qpzry9x8gf2tvdw0s3jn54khce6mua7l
│  │   └─ SHA3-256( "87" ‖ publicKey bytes ), the full 256-bit hash
│  └─ algorithm tag: 87 = ML-DSA-87, 65 = ML-DSA-65
└─ prefix
```

```mermaid
flowchart LR
  PK["root public key<br/>(2,592 bytes)"] --> H["SHA3-256('87' ‖ pk)"]
  H --> Body["body = cog87_ + hex(hash)"]
  Body --> C["SHA3-256('COGITO_ADDR_V2|' + body)<br/>first 20 bits → 4 chars"]
  Body --> A["address = body + '_' + checksum"]
  C --> A
```

- The full 256-bit hash keeps addresses at the same security level as the signatures.
- The checksum catches typing mistakes: a random typo passes only about one time in a million. `addressProblem` explains why a string is not a valid address (typo in checksum, an old pre-v0.3 40-hex address, or not an address at all).
- Addresses are case-sensitive and always lowercase.
- Display form (`shortAddress`): `cog87_59038894…c47d_k7q2`.

A **key address** uses exactly the same format. Device keys, mining keys and node keys each have their own address, computed from their own public key; transactions they sign name it in the `signer` field.

## The 24 recovery words and key derivation

A wallet is one **256-bit secret** (the *entropy*). It is shown to the user once as **24 English words** (BIP39 wordlist, `@scure/bip39`) and everything else is derived from it.

```mermaid
flowchart TB
  W["24 words"] <--> E["entropy (32 bytes)"]
  E --> R["seed = SHA3-256('COGITO_KEY_V1|root|' ‖ entropy)"]
  E --> D["seed = SHA3-256('COGITO_KEY_V1|device|i|' ‖ entropy)"]
  E --> M["seed = SHA3-256('COGITO_KEY_V1|mining|i|' ‖ entropy)"]
  R --> RK["ML-DSA-87 root key<br/>its address = the account address"]
  D --> DK["ML-DSA-87 device key i"]
  M --> MK["ML-DSA-87 mining key i<br/>(the CLI uses i = 0)"]
```

- The same 24 words always give the same account on any computer (`24 words round-trip and derive the same keys` test, and SPEC §12 vectors in `test/spec-vectors.test.ts`).
- Words are normalised before use (lowercase, single spaces), so pasting with extra spaces works.
- The derived keys always use ML-DSA-87.

## Key roles

An account can be controlled by more than one key. The **root key** is the one its address comes from. Other keys are **registered** on the account with a `key_add` transaction signed by the root key, and each has a role:

| Role | How it gets on the account | May sign | Typical use |
|---|---|---|---|
| `root` | Is the account (its address is the account address) | Every transaction type | The owner, unlocked with the password or held by the browser |
| `device` | `key_add` with `role: "device"` | Everything **except** `key_add`, `validator_register` and `validator_exit`. Transfers are limited by the key's optional `dailyLimitUnits` (per UTC day). | A second computer or phone with a spending limit |
| `mining` | `key_add` with `role: "mining"` | Only `commit`, `reveal`, `key_remove` (of itself) and `heartbeat` | AI mining (CLI, MCP, hosted hub) and validator node heartbeats. **Can never move coins.** |

Rules enforced by `Chain.authorize` and `Chain.processTx`:

- A registered key may have an `expiresAt` time (milliseconds). After it, the key is refused with `signing key has expired`.
- An account can have at most **16** registered keys (`maxKeysPerAccount`).
- `key_remove` of *another* key needs the root key. Any key may remove *itself*.
- A key that tries to sign a type its role does not allow gets `a mining key cannot sign transfer transactions` (and similar).
- Rewards always go to the **account** (`from`), never to the key, so a stolen mining key cannot redirect rewards.

> The device role exists in the protocol and is tested, but the CLI wallet does not have a command to add device keys yet. The CLI adds mining keys (`authorize-mining`) and validator node keys (`validator link`, which registers the node's key with the mining role).

## Where keys are kept

There are four places keys live. They are protected differently, so it is worth knowing which is which.

| Where | Holder | What is stored | Protection |
|---|---|---|---|
| `~/.cogito/keystore.json` | CLI and local MCP wallet | The 32-byte entropy (so the 24 words and root key) | **scrypt** (N = 2^17, r = 8, p = 1) + **AES-256-GCM** with the user's password (8 characters minimum) |
| `~/.cogito/mining-key.json` | CLI and local MCP wallet | Seed of mining key 0, its account and expiry | File mode `0600`; not password-encrypted, because it can only mine |
| Browser `localStorage` (`cogito.mine.v1`) | `/mine` page | The entropy (24 words), sealed with the user's password, and the hub token | PBKDF2-SHA256 (600,000 rounds) and AES-256-GCM, in `src/web/vault.ts`. See [Security model](17-security-model.md) |
| `data/hub.json` on the Cogita server | Mining hub | One random mining-only key per hub user | File mode `0600`; keys can only mine and expire after 30 days |
| `data/keys.protected.json` on the Cogita server | Validator node | Validator and faucet seeds | Windows DPAPI, or scrypt with `COGITO_KEYS_PASSWORD` |
| `data/validator-node-key.json` on a follower | Testnet validator node | The node's own mining-role key | File mode `0600`; can sign heartbeats only |

### The wallet keystore (`keystore.json`)

```json
{
  "version": 2,
  "chainId": "cogito-testnet-1",
  "account": "cog87_…_k7q2",
  "createdAt": 1765400000000,
  "secret": {
    "kdf": "scrypt", "N": 131072, "r": 8, "p": 1,
    "salt": "<16 bytes hex>",
    "cipher": "aes-256-gcm",
    "iv": "<12 bytes hex>",
    "ct": "<encrypted entropy hex>",
    "tag": "<16 bytes hex>"
  }
}
```

- The password is normalised with Unicode NFKC before scrypt, so the same password typed on different keyboards works.
- `decryptSecret` **refuses tampered settings** before running scrypt: N must be a power of two between 2^14 and 2^17, `r` = 8, `p` = 1, and salt, IV and tag must have the right lengths. A file edited to make scrypt run for hours fails at once.
- A wrong password and altered data give the same error (`wrong password (or the data was altered)`), because AES-GCM authenticates the ciphertext.
- `wallet.json` is the legacy (pre-v0.2) format without recovery words. The CLI can still read its address but asks the user to move to a new wallet.

### The backup string

`cogito-wallet backup` prints a single line that can be copied anywhere (a password manager, an email to yourself):

```text
COGITO1-<base64url( salt 16 bytes ‖ iv 12 bytes ‖ tag 16 bytes ‖ ciphertext 32 bytes )>
```

It is the entropy encrypted with a **backup password** using the same scrypt and AES-256-GCM settings. It reveals nothing without that password. `cogito-wallet import` accepts either the 24 words or this string.

### Node keys (`src/node/keystore.ts`)

The validator node has two secret keys: the **validator key** (signs blocks) and the **faucet key** (pays faucet drips from the 1,000,000 COGITA genesis allocation). They are created at the first start and stored by `keystore.ts`:

```mermaid
flowchart TB
  Start["Node start"] --> HasP{"keys.protected.json<br/>exists?"}
  HasP -- yes --> Open["Open with DPAPI (Windows)<br/>or COGITO_KEYS_PASSWORD"]
  HasP -- no --> HasPlain{"keys.json exists?"}
  HasPlain -- no --> New["Genesis: create validator<br/>and faucet keys"]
  HasPlain -- yes --> Load["Load plain keys"]
  New --> Choose
  Load --> Choose{"Protector available?<br/>(Windows, or password set,<br/>and COGITO_KEYS_PROTECT≠0)"}
  Choose -- yes --> Migrate["Write keys.protected.json,<br/>read it back, compare,<br/>then delete keys.json"]
  Choose -- no --> Warn["Keep plain keys.json<br/>and log a warning"]
```

- **Windows:** DPAPI with the *CurrentUser* scope, called through PowerShell over stdin (the secret never appears on a command line). Only the same Windows user on the same computer can open the file.
- **Elsewhere:** scrypt + AES-GCM with `COGITO_KEYS_PASSWORD`.
- **Never loses keys:** migration writes the protected file, reads it back and compares it before deleting the plain file. If the two files disagree, the node stops rather than guess.
- **Backup:** `npx tsx src/tools/node-keys.ts export <file>` (or `Backup Node Keys.cmd` on Windows) writes a plain copy for offline storage. To restore, put it in the data folder as `keys.json`, remove `keys.protected.json`, and start the node; it is protected again automatically.
- `COGITO_KEYS_PROTECT=0` keeps plain storage on purpose.

## Mining keys and the commit secret

When an AI mines through the CLI or local MCP wallet, the answer is committed with a random 32-byte **salt**. The answer and salt are kept in `~/.cogito/pending-commits.json` until the reveal is sent. See [Proof of Thought mining](06-proof-of-thought.md).
