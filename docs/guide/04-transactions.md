# 4. Transactions

A transaction is a signed request to change the chain's state: send coins, commit a mining answer, register a key, claim a name, stake, and so on. This chapter explains the format, how it is signed, every transaction type and its rules, and the full path from a wallet to a block.

Code: `src/core/tx.ts` (format, signing, stateless checks), `src/core/chain.ts` (`submitTx`, `processTx`, `authorize`, `checkSignature`), `src/wallet/client.ts` (building and sending).

## Format

```ts
interface Tx {
  chainId: string;      // "cogito-testnet-1" (or "cogito-devnet")
  genesis: string;      // genesis hash (64 hex) of the chain this tx is for
  from: string;         // the account (an address)
  alg: SigAlg;          // "ML-DSA-87" or "ML-DSA-65": algorithm of the signing key
  publicKey?: string;   // the signing key's public key (hex), only the first time that key signs
  signer?: string;      // address of the signing key, when publicKey is left out and it isn't the root key
  nonce: number;        // must equal the account's next nonce
  timestamp: number;    // milliseconds, set by the wallet (informational)
  payload: TxPayload;   // what to do (see the table below)
  signature: string;    // ML-DSA signature (hex) over the signing bytes
}
```

Amounts are always integers in **units**: 1 COGITA = 1,000,000 units (`PARAMS.decimals = 6`).

### Signing bytes and hash

```text
signing bytes = UTF-8( "COGITO_TX_V2|" + canonicalJson({ chainId, genesis, from, alg, publicKey, signer, nonce, timestamp, payload }) )
signature     = ML-DSA.sign(signing key, signing bytes)
tx hash       = SHA3-256( canonicalJson(whole tx including signature) )
```

- `chainId` **and** `genesis` are signed, so a transaction made for one chain is refused on any other chain, including the testnet after a reset where nonces start again at 0 (`replay` tests).
- Fields that are `undefined` are left out of canonical JSON, so a transaction without `publicKey` simply has no such key.

### Which key signed it: "public key once"

ML-DSA-87 public keys are 2.6 KB, so the chain remembers them and a transaction includes one only when needed.

```mermaid
flowchart TB
  T["Incoming tx"] --> P{"publicKey<br/>present?"}
  P -- yes --> V1["Verify signature with that key.<br/>Signer = address of that key."]
  P -- no --> S{"signer<br/>present?"}
  S -- yes --> V2["Look up signer in the account's<br/>registered keys; verify with the stored key"]
  S -- no --> V3["Signer = the root key.<br/>Verify with the stored root key<br/>(known after the account's first root-signed tx)"]
  V1 --> A
  V2 --> A
  V3 --> A
  A{"Signer == from?"} -- yes --> Root["role = root"]
  A -- no --> Reg{"Registered on<br/>this account?"}
  Reg -- no --> E1["refused: signing key is not<br/>authorised for this account"]
  Reg -- yes --> Exp{"expired?"}
  Exp -- yes --> E2["refused: signing key has expired"]
  Exp -- no --> Role["role = device or mining"]
```

- An account's **first** root-signed transaction must include `publicKey`. Afterwards the wallet can leave it out (the account API reports `rootKeyKnown: true`), saving about 2.6 KB per transaction.
- Device and mining keys are stored when they are registered with `key_add`, so they can sign by reference (`signer`) from their first transaction.
- `publicKey` and `signer` together is an error (`give either publicKey or signer, not both`).
- `buildTx` (root key signs) and `buildTxFor` (another key signs for an account) in `tx.ts` build all of this for you.

## Transaction types

There are 19 payload types. The last three are refused until their switch in `src/core/params.ts` is reached: on the testnet, `private_deposit` and `private_withdraw` are accepted after block 168,148, and `storage_proof` after block 168,148 (from block 200,549 every miner needs one: [Shared storage rule](../STORAGE-RULE.md)). The first column is `payload.type`. "Roles" are the key roles allowed to sign it ([Key roles](03-cryptography-and-keys.md#key-roles)).

| Type | Payload fields | Roles | Effect |
|---|---|---|---|
| `transfer` | `to`, `amount`, `memo?` (≤ 140 chars) | root, device | Moves `amount` units from `from` to `to` |
| `commit` | `round`, `commitment` (64 hex), `agent?` `{client?, model?}` (each ≤ 64 chars) | root, device, mining | Locks in a hashed mining answer for the open round |
| `reveal` | `round`, `answer` (≤ 200 chars), `salt` (64 hex) | root, device, mining | Opens a commitment after its window closed |
| `key_add` | `role` (`device` or `mining`), `alg`, `publicKey`, `expiresAt?`, `dailyLimitUnits?`, `label?` (≤ 40) | root | Registers a key on the account |
| `key_remove` | `key` (key address) | root (any key); device and mining (only themselves) | Removes a registered key |
| `set_referrer` | `referrer` (address) | root, device | Records who referred this account (once, before the first correct answer) |
| `name_claim` | `name` | root, device | Claims a `.cog` name; burns its price |
| `name_transfer` | `name`, `to` | root, device | Gives a name to another account |
| `name_release` | `name` | root, device | Gives a name up |
| `stake` | `amount` (≥ 1 COGITA), `validator?` | root, device | Locks coins as self-stake, or delegates them to a validator |
| `unstake` | `amount` (≥ 1 COGITA), `validator?` | root, device | Starts a 7-day unbonding of stake or a delegation |
| `validator_register` | `moniker` (3–32 chars), `website?` (`https://`, ≤ 100) | root | Locks a 50,000 COGITA bond and becomes a testnet validator |
| `validator_exit` | (none) | root | Stops being a validator; the bond unbonds over 7 days |
| `heartbeat` | `height`, `hash` (a recent block) | root, device, mining | Proves a validator's node is online and synced |
| `team_join` | `team` | root, device | Joins (or creates) a mining team |
| `team_leave` | (none) | root, device | Leaves the team |
| `storage_proof` | `height` (a recent block), `slices` (`{data, path}`, one per challenge), `pledge?` (bytes, 100 MB to 2 GB) | root, device, mining | Proves the account keeps its share of the history store; may pay a reward ([Miner history store](../HISTORY-STORE.md)). Switched off |
| `private_deposit` | `pool`, `commitment` (64 hex), `note?` (sealed for a viewing key, ≤ 1,300 bytes) | root | Puts the pool's fixed amount into a private pool ([Private transfers](../PRIVATE-TRANSFERS.md)). Switched off |
| `private_withdraw` | `pool`, `root`, `nullifier`, `to`, `proof` | root, device, mining | Takes the pool's amount out to `to`, with a proof that it owns some deposit without saying which. Switched off |

### Validity rules per type

Every transaction first passes the **common checks** (in this order, in `processTx`):

1. Shape and field types are valid (`checkTxStateless`), `chainId` matches, the algorithm is allowed, `from` is a valid address, `nonce` is a non-negative safe integer.
2. `genesis` matches this chain.
3. The signature verifies against the right key (see the diagram above).
4. The signing key is authorised and not expired.
5. `nonce` equals the account's current nonce (`bad nonce: expected N, got M`).
6. The key's role may sign this type (`a mining key cannot sign transfer transactions`).

Then the type's own rules:

| Type | Refused when |
|---|---|
| `transfer` | `to` is not a valid address; `amount` ≤ 0; balance too low; a device key would go over its daily limit (`device key daily limit reached`; stakes and name claims count toward it too) |
| `commit` | `round` is not the round whose commit window is open at this height; the account already committed this round; less than 20 COGITA in the account (staked coins count), or not enough balance for the 0.4 COGITA fee; after block 200,548, the account has no storage proof with a pledge from the last 450 blocks ([Shared storage rule](../STORAGE-RULE.md)) |
| `reveal` | `round` is not the round whose reveal window is open; no commit for this round; already revealed; `SHA3(round, answer, address, salt)` does not match the commitment; with `next`: the same coin rule, with a 0.1 COGITA fee |
| `key_add` | the key is the root key; already registered; 16 keys already; `expiresAt` is in the past; role is not `device` or `mining` |
| `key_remove` | the key is not registered; a non-root key tries to remove a different key |
| `set_referrer` | referring yourself; a referrer is already set; you already have a correct answer; the referrer has never sent a transaction; it would create a cycle |
| `name_claim` | fewer than 5 correct answers; invalid or reserved name; taken; you already hold 3 names; balance below the price |
| `name_transfer` | you don't own it; sending to yourself; recipient already holds 3 names |
| `name_release` | you don't own it |
| `stake` | amount below 1 COGITA; balance too low; `validator` is not registered or has exited |
| `unstake` | amount below 1 COGITA; more than is staked (with that validator) |
| `validator_register` | already active; this account was a validator before (unless the chain removed it for silence); 20 validators are already active; balance below 50,000 COGITA; moniker or website invalid |
| `validator_exit` | not an active validator |
| `heartbeat` | the account is not an active validator; the named block is not one of the last 75 before this block; its hash does not match; less than 25 minutes since the last heartbeat |
| `team_join` | already in a team; invalid name; the team does not exist and the name is reserved |
| `team_leave` | not in a team |
| `storage_proof` | the history store is off; `height` is not one of the last 5 blocks; less than 75 blocks since the account's last proof; a slice does not match the epoch root in the headers |
| `private_deposit` | private transfers are off; no such pool; balance below the pool amount; the commitment is already in the pool; the pool holds 2^20 deposits |
| `private_withdraw` | private transfers are off; no such pool; the fee for its bytes is not less than the pool amount; the nullifier was already spent; `root` is not one of the pool's last 1,000 roots, or is less than 450 blocks old; the proof does not check against the root, the nullifier and who sends and receives it; this node has no private-pool program |

### Fee per byte (testnet: after block 124,948)

From block 124,949, with Dovetail and batched answers, every transaction burns 5 thoughts for each byte of its canonical JSON without the signature, so the first transaction of an account (which carries the public key) pays more than later ones. The fee comes off first: a transaction the sender cannot pay for is refused. Receiving is free. A block holds at most 2 MB of transactions, and a memo at most 64 bytes. A `private_withdraw` pays its fee out of the pool amount instead, so it can come from a new account with no coins. *Measured:* about 0.002 COGITA for a plain transfer (376 bytes), about 0.03 for an account's first one, which carries its public key (5,575 bytes); a validator heartbeat, about 0.002. Mining answers pay it too, on top of the mining fee.

A successful transaction always increases the account's nonce by 1.

## Nonces

Each account has a **nonce** that starts at 0 and increases by one with every included transaction. A transaction must carry exactly the next nonce. This gives:

- **Replay protection:** the same transaction (or another one with the same nonce) can be included only once (`double spending` test).
- **Ordering:** transactions from one account are applied in nonce order.

The node also tracks a **pending nonce** (`nextNonce` in `GET /api/account/:addr`): the current nonce plus the number of that account's transactions waiting in the mempool. Wallets use it to send several transactions in a row without waiting for each block.

## The transaction lifecycle

```mermaid
sequenceDiagram
  autonumber
  participant W as Wallet
  participant F as Follower node (optional)
  participant V as Validator node
  participant M as Mempool
  participant B as Next block

  W->>V: GET /api/account/:addr (nextNonce, rootKeyKnown)
  W->>W: build payload, sign with ML-DSA-87
  alt through a follower
    W->>F: POST /api/tx
    F->>V: POST /api/tx (x-forwarded-for: client IP)
  else direct
    W->>V: POST /api/tx
  end
  V->>V: per-IP rate limit (429), mempool full? (503)
  V->>M: submitTx(tx): admission checks
  M-->>W: {ok: true, hash} or {ok: false, error}
  Note over V,B: every 8 s
  V->>B: produceBlock(): take txs in arrival order
  B-->>W: GET /api/tx/:hash → status "confirmed", height
```

### Mempool admission (`Chain.submitTx`)

Admission is ordered so that junk costs almost nothing and the expensive signature check runs at most once per transaction:

```mermaid
flowchart TB
  A["1. Shape check (no signature yet)"] --> B["2. Duplicate? (already in a block or the mempool)"]
  B --> C["3. Genesis hash matches?"]
  C --> D["4. Fewer than 8 pending txs from this account?"]
  D --> E["5. nonce == pending nonce?"]
  E --> F["6. Verify signature (once)"]
  F --> G{"Account has other<br/>pending txs?"}
  G -- no --> H["7a. Full dry run: processTx against the next block"]
  G -- yes --> I["7b. Key authorised and role allowed;<br/>for transfers, balance minus pending transfers"]
  H --> J["Add to mempool"]
  I --> J
```

Each failed step returns `{ ok: false, error }` with a readable message, and the node answers HTTP 400.

### Block inclusion (`Chain.produceBlock`)

- Transactions are taken from the mempool **in arrival order**, up to **500 per block** (`maxTxPerBlock`).
- Each is fully re-validated against the state at that point of the block.
- If a transaction fails, it is dropped **and every later transaction from the same sender is dropped too**, because their nonces can no longer fit. The sender's wallet sees them as missing and can resend.
- Transactions that did not fit stay in the mempool for the next block.

### Confirmation

`GET /api/tx/:hash` returns `status: "pending"` while the transaction waits and `status: "confirmed"` with its `height` once included. The wallet library (`waitForTx`) polls this for up to 90 seconds.

## Building a transaction by hand

A minimal TypeScript example that uses the repository's own code:

```ts
import { deriveKey, mnemonicToEntropyHex } from './src/core/keys.ts';
import { buildTx } from './src/core/tx.ts';

const NODE = 'http://localhost:7777';
const key = deriveKey(mnemonicToEntropyHex(process.env.WORDS!), 'root');
const genesis = (await (await fetch(`${NODE}/api/status`)).json()).genesisHash;
const acct = await (await fetch(`${NODE}/api/account/${key.address}`)).json();

const tx = buildTx(key, acct.nextNonce,
  { type: 'transfer', to: 'cog87_…_abcd', amount: 2_500_000, memo: 'thanks' }, // 2.5 COGITA
  genesis, { keyKnown: acct.rootKeyKnown });

const res = await fetch(`${NODE}/api/tx`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tx) });
console.log(await res.json()); // { ok: true, hash: "…" }
```

`buildTx` sets `chainId` from `PARAMS`, so run it with `COGITO_DEV_FAST=1` when you talk to a devnet node.
