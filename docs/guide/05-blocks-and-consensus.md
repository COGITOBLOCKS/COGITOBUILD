# 5. Blocks, consensus and state

This chapter explains how the chain starts, how blocks are made and checked, what the state root covers, what happens at the end of every block, and how follower nodes stay in sync.

Code: `src/core/chain.ts` (`Chain` constructor, `produceBlock`, `applyBlock`, `endOfBlock`, `stateRoot`), `src/node/server.ts` (bootstrap, block loop, sync, persistence).

## Consensus in one paragraph

Cogita Chain today uses a **single validator** (proof of authority). The validator key is fixed in genesis. Only blocks signed by that key are valid. Every other node re-executes every transaction in every block and compares the resulting **state root** with the one in the block header, so the validator cannot invent balances or break any rule without every follower rejecting the block. What a single validator *can* do is stop producing blocks or leave out transactions. Multi-validator consensus is on the [roadmap](../ROADMAP.md); the code refuses a genesis with more than one validator until it exists (`hardening` test).

## Genesis

The first time a validator node starts with an empty data folder, `loadGenesis` in `server.ts`:

1. generates a **validator key** and a **faucet key** (ML-DSA-87, random seeds),
2. writes them with the node keystore (`keys.protected.json`, see [Node keys](03-cryptography-and-keys.md#node-keys-srcnodekeystorets)),
3. writes `data/genesis.json`:

```json
{
  "chainId": "cogito-testnet-1",
  "timestamp": 1764000000000,
  "message": "NSA, Dec 2 2026: \"immediately accelerate the transition to post-quantum cryptography\". Cogito: post-quantum from block zero, mined by thinking machines.",
  "validators": [{ "address": "cog87_…", "alg": "ML-DSA-87", "publicKey": "…" }],
  "allocations": [{ "address": "cog87_…", "units": 1000000000000, "label": "testnet faucet" }]
}
```

- **Genesis hash** = `SHA3-256("COGITO_GENESIS_V1|" + canonicalJson(genesis))`. It is "block 0": the chain's height starts at 0, and every transaction must name this hash in its `genesis` field.
- The only coins that exist at genesis are the **1,000,000 COGITA** faucet allocation (`faucetGenesisUnits`). Every other coin is mined.
- A follower downloads genesis once from its peer (`GET /api/genesis`) and keeps it in its own `genesis.json`.
- The `Chain` constructor refuses a genesis whose `chainId` differs from `PARAMS.chainId`, so a devnet node cannot start on testnet data and the other way round.

## Block format

```ts
interface Block {
  height: number;     // 1, 2, 3, … (genesis is height 0)
  prevHash: string;   // hash of the previous block (the genesis hash for block 1)
  timestamp: number;  // milliseconds, strictly increasing
  proposer: string;   // validator address
  txRoot: string;     // SHA3-256 of the concatenated tx hashes, in block order
  stateRoot: string;  // SHA3-256 of the consensus state after this block (see below)
  txs: Tx[];          // up to 200 transactions (500 up to block 103,596)
  hash: string;       // SHA3-256 of the header bytes
  signature: string;  // ML-DSA signature of the header bytes by the proposer
  // Switched off until their height (see below):
  sigProof?: string;        // one Dovetail proof for the signatures of the folded transactions (hex)
  sigProofVersion?: number; // which Dovetail version made it
  history?: { epoch: number; root: string; pieceBytes: number[] }; // the history store root of the epoch just finished
}
```

```text
header bytes = UTF-8( "COGITO_BLOCK_V1|" + canonicalJson({ height, prevHash, timestamp, proposer, txRoot, stateRoot }) )
hash         = SHA3-256(header bytes)
signature    = ML-DSA.sign(validator key, header bytes)
```

Because the header contains `txRoot` and `stateRoot`, the signature covers every transaction and the full resulting state.

## Producing a block (validator)

The validator produces a block every **8 seconds**, a round is 10 blocks (80 seconds) that pay 200 COGITA, and a block holds at most 200 transactions (`PARAMS.upgrade`, `src/core/schedule.ts`). Blocks up to 103,596 (31 December 2026) keep the older rules: 20 seconds (`blockTimeMs`), rounds of 2 blocks that pay 100 COGITA, and at most 500 transactions.

It produces a block even when the mempool is empty, because empty blocks still move mining rounds forward.

```mermaid
sequenceDiagram
  autonumber
  participant T as Timer (aligned to 8 s wall-clock slots)
  participant C as Chain
  participant D as data/blocks.jsonl
  participant H as Mining hub

  T->>C: produceBlock(validatorKey)
  C->>C: take mempool txs in arrival order (≤ 200),<br/>re-validate each against the running state
  C->>C: drop a failing tx and all later txs from its sender
  C->>C: endOfBlock(): unbonding releases, round settlement,<br/>daily staking credits
  C->>C: header with txRoot and stateRoot, then hash and sign
  C->>D: append one JSON line and flush it to the disk
  C->>C: commitBlock(): index txs, the block is now the tip
  T->>H: hub.tick(): promote confirmed sign-ups,<br/>send due reveals for hub users
```

- The first tick waits until the next multiple of the block time on the wall clock, so blocks stay on a regular schedule after restarts.
- A block's timestamp is at least one millisecond after the previous block's.

## Applying a block (followers and start-up replay)

`Chain.applyBlock(block)` checks, in order:

| Check | Error if it fails |
|---|---|
| `height` is the next height | `expected height N, got M` |
| `prevHash` is the current tip | `prevHash mismatch` |
| `timestamp` is greater than the previous block's | `block timestamp must increase` |
| `timestamp` is at most 15 s ahead of this node's clock (`maxClockDriftMs`) | `block timestamp is in the future` |
| `proposer` is a genesis validator | `unknown proposer` |
| `hash` equals SHA3 of the header bytes | `bad block hash` |
| `signature` verifies with the proposer's key | `bad block signature` |
| `txRoot` matches the transactions | `bad txRoot` |
| every transaction is valid in order (full `processTx`, including signatures) | `invalid tx in block N: …` |
| after `endOfBlock`, the state root matches | `stateRoot mismatch at N` |

**All or nothing.** Before running the transactions, `applyBlock` takes a snapshot of every structure a block can change. If anything fails, the snapshot is restored, so a bad block leaves the node exactly as it was (`hardening` test: *a block that fails halfway changes nothing*). At start-up, replay of `blocks.jsonl` skips the snapshot for speed, because any failure there stops the node anyway.

After a block applies, its transactions are removed from the local mempool.

## End-of-block work

After the transactions of every block (in both `produceBlock` and `applyBlock`), `endOfBlock(height, timestamp)` runs three steps in this fixed order:

```mermaid
flowchart LR
  A["1. Release unbonding entries<br/>whose releaseAt ≤ block time<br/>(coins return to balances)"] --> B["2. settleIfDue(): if height is a<br/>multiple of 2 and ≥ 4, settle round<br/>height/2 − 2 (rewards, points)"]
  B --> C["3. dailyStakingCredits(): on the first block<br/>of a new UTC day, credit staking,<br/>validator and commission points<br/>for the day that ended"]
```

- Step 1 changes balances (consensus).
- Step 2 changes balances (mining rewards, consensus) and points (derived). See [Proof of Thought mining](06-proof-of-thought.md#settlement).
- Step 3 changes points only (derived). See [Staking and validators](08-staking-and-validators.md#daily-staking-points).

## The state root

The state root is the hash of the **consensus state**: everything that decides whether a future transaction is valid or how many coins someone has.

```text
entries = every account with a non-zero balance, nonce, keys, referrer or names, sorted by address, as
          [address, balance, nonce, referrer|null, rootKey|null, keys sorted by address, names]

if no stakes, delegations, validators, unbonding entries or teams exist:
    stateRoot = SHA3-256( canonicalJson(entries) )
else:
    stateRoot = SHA3-256( canonicalJson(entries) + "|COGITO_STATE_V06|" + canonicalJson({
                  selfStakes, delegations, validators, unbonding, teams }) )   // maps sorted by key
```

The two-form formula means every block made before v0.6 features were first used keeps exactly the same state root (`staking` test: *before any v0.6 transaction the state root is exactly the old formula*). That is why v0.6 did not need a testnet reset.

### Consensus state versus derived state

| Consensus state (in the state root) | Derived state (recomputed by every node, not in the state root) |
|---|---|
| Balances, nonces | Points (mining, referral, staking, validator, quest) and the points ledger |
| Root keys and registered keys (role, expiry, daily limit and spend) | Streaks, solve counts, solve days, badges (Genesis Miner) |
| Referrer of each account | Referral carry, referral tree |
| Names and owners | Mining stats per account and per AI model, leaderboards |
| Self-stakes, delegations, validators, unbonding queue, teams | Heartbeat counts and uptime, mined-coin totals |
| — | Open commits and reveals of unsettled rounds |

Derived state is still deterministic: every honest node computes the same points from the same blocks. It is kept out of the state root, so it can never decide whether a block is valid or change a balance.

> Open commits and reveals are not in the state root, but they affect which `commit` and `reveal` transactions are valid. They are rebuilt exactly by replaying blocks, which every node does.

## Persistence and replay

- Every block is appended as one line of JSON to `data/blocks.jsonl` and flushed to the disk **before** it joins the chain (`BlockFile` in `src/node/block-file.ts`).
- If the write fails, the partial line is removed and the validator pauses: it makes no other block, takes no transactions, and retries the same block at every slot. `/api/status` reports `waitingToSave: true`. Followers keep their old state and fetch the block again.
- A node can keep signatures apart from the chain (`blocks.slim`). See [below](#storing-signatures-apart).
- Only the newest block and small indexes stay in memory. Older blocks are read back from the file on request.
- A last line cut off by a crash is moved to `blocks.jsonl.torn` at the next start. No one can have seen that block.
- On start, the node loads `genesis.json`, creates the `Chain`, and replays every block with `applyBlock` (`replayed and verified N blocks`). It wrote these blocks after checking them in full, so it checks block signatures and state roots again only on every 1000th block and the last one. `COGITO_FULL_VERIFY=1` checks everything it has.
- If the file has a hole or an unreadable block, the node changes nothing, exits, and points to the [repair tool](13-running-a-node.md#repairing-a-damaged-chain).
- After a rule change marked `[consensus]` that has no activation height, old data does not load. See [Resetting the testnet](13-running-a-node.md#resetting-after-a-consensus-change).

## Storing signatures apart

Signatures are about 91% of a block's JSON, and random, so they do not compress. After a block is accepted they are only needed to show someone else that it was signed. `SlimBlockFile` (`src/node/slim-file.ts`) therefore saves a block in two places:

```mermaid
flowchart LR
  B[Block arrives] --> V["Every ML-DSA-87 signature<br/>checked in full"]
  V --> S["signatures/<br/>written and flushed first"]
  S --> C["blocks.slim<br/>signature → hash of its transaction"]
  C --> T[Block joins the chain]
  S -. "older than 2 days,<br/>copy confirmed" .-> A[(Archive bucket)]
  A -. "a new node asks<br/>for old blocks" .-> F["Full block, byte for byte,<br/>checked again by the new node"]
```

- **Why the record is still tamper-evident.** `txRoot` is the hash of the transaction hashes, and each of those covers its signature. With the hashes kept, `txRoot` and the block hash can still be recomputed.
- **Reading back.** Signatures are put back into the block and each transaction is hashed again. A signature that gives a different hash is never handed out.
- **Crash safety.** Signatures are flushed before the block. A stop in between leaves signatures for a block that was never accepted; the next save replaces them.
- **From outside.** A block that arrives without real signatures is refused, like any other invalid block.
- **On a restart** old transaction signatures are not checked a second time. The hash links, transaction roots and state roots are, and the newest block is checked in full.

## Batched mining answers

*Live on the testnet after block 124,948 (planned for about 2 January 2027, 20:00 UTC: 3 January, 12 AM in Dubai), with Dovetail signature proofs: `PARAMS.batching.fromHeight` is 124,948.*

Nearly all transactions are mining answers. From a set height they get their own places in each block (1,000, beside the 200 for everything else), and the block's `txRoot` also covers each answer without its signature. Miners, wallets and the hosted hub send the same signed answers as before.

- **Every node still checks every signature** when a block arrives. Nobody who gathers answers has to be trusted.
- **After 7 days a node may delete the signatures of answers.** Set `COGITO_PRUNE_ANSWERS=1` to do so; without it a node keeps them all. *Measured* with 1,000 joined answers in a block: 145 bytes per answer stay for good, and 4,631 bytes can go.
- **Everything else is kept:** the answers themselves, balances, points, transaction hashes, and the signatures of payments, keys, stakes, names and blocks.
- **The cost:** someone who joins later can't check the signatures of old answers. They rely on the validator that signed those blocks and on the nodes that checked them in time.
- **What it doesn't change:** a new block still travels with all its signatures.

Setting the height is a consensus change: every node must update first.

## Scheduled and switched-off rules

The rules below are in the code and tested, each behind its own switch in `src/core/params.ts`. Version 0.7.0 gives four of them a start height: Dovetail signature proofs and the fee per byte after block 124,948, private transfers and the history store after block 168,148, and the storage rule for mining after block 200,548 ([the January 2027 upgrade](../UPGRADE-2027-01.md)). Bigger blocks and the paid storage reward still have none. Setting a height is a consensus change: every node must update first.

### Dovetail signature proofs (`PARAMS.dovetail`)

When a block has at least 25 ML-DSA-87 transactions, the validator can fold their signatures into one Dovetail proof (`sigProof`, about 110 KB for 256 to 65,536 signatures). Each folded transaction keeps the hash of its signature, written `@` and 64 hex, and `txRoot` covers each transaction's body and that hash. Every node checks the proof with the keys the chain holds; if it fails, the whole block is refused. Each version of the proof pins one Dovetail commit, a new version starts at an announced height, and `untilHeight` goes back to plain signatures. The original signatures are kept for an hour and served at `/api/block/<height>/original-signatures`. Details and measurements: [Dovetail signature proofs](../DOVETAIL.md).

### Bigger blocks (switched off) and fees per byte (after block 124,948) (`PARAMS.throughput`, `PARAMS.fees`)

2,500 transactions a block, 8-second blocks and rounds of 3 blocks that pay 60 COGITA, so the coins made a day stay the same. Every transaction burns 5 thoughts a byte, and a block holds at most 2 MB of transactions ([Transactions](04-transactions.md#fee-per-byte-testnet-after-block-124948)).

### Miner history store (`PARAMS.storage`)

Every 10,800 blocks (a day) make an epoch. The first block after it carries `history`: the Merkle root over the epoch's blocks, cut into 16 data and 16 parity pieces (any 16 rebuild them). Each miner keeps about 1% of the pieces and proves it with `storage_proof` on random slices, for its own reward. Every node works the root out itself and refuses a wrong one. Details: [Miner history store](../HISTORY-STORE.md).

### Private transfers (`PARAMS.privacy`)

Pools of 10, 100 and 1,000 COGITA. After each block with deposits, every node works out the pool's new tree root; a withdrawal proves with a Plonky3 STARK that it owns some deposit under a root at least 450 blocks old. The pools, their last roots and the spent nullifiers are part of the state root once a pool exists. Details: [Private transfers](../PRIVATE-TRANSFERS.md).

## Followers: staying in sync

```mermaid
sequenceDiagram
  autonumber
  participant F as Follower
  participant P as Peer (COGITO_PEER)

  F->>P: GET /api/genesis (first start only)
  loop every 3 seconds
    F->>P: GET /api/blocks/from/{height+1}?limit=200
    P-->>F: up to 200 full blocks
    F->>F: applyBlock() each (full validation), append to blocks.jsonl
    Note over F: repeat at once while blocks keep coming
  end
  Note over F,P: Users of the follower
  F->>P: POST /api/tx and POST /api/faucet are forwarded<br/>with x-forwarded-for = the user's IP
```

- A follower verifies everything itself; it does not trust the peer's state, only its blocks.
- It does not run the faucet or the mining hub (those routes answer 404 or are forwarded).
- If the peer is unreachable, it logs `sync error` and tries again 3 s later.

## Timing summary

| Item | Value | Parameter |
|---|---|---|
| Block time | 8 s; 20 s up to block 103,596 | `blockTimeMs`, `upgrade.blockTimeMs` |
| Blocks per mining round | 10 (80 s); 2 (40 s) up to block 103,596 | `roundBlocks`, `upgrade.roundBlocks` |
| Max transactions per block | 200; 500 up to block 103,596 | `maxTxPerBlock`, `upgrade.maxTxPerBlock` |
| Round reward | 200 COGITA; 100 up to block 103,596 | `roundRewardUnits`, `upgrade.roundRewardUnits` |
| Fee per sealed answer, burned | 0.4 COGITA, or 0.1 with a reveal; none up to block 103,596 | `upgrade.commitFeeUnits`, `upgrade.joinedCommitFeeUnits` |
| Coins needed to mine | 20 COGITA; none up to block 103,596 | `upgrade.minHoldingUnits` |
| Active validators | 20; no limit up to block 103,596 | `upgrade.maxValidators` |
| Silence that removes a validator | 21,600 blocks (2 days), counted from block 103,596 | `upgrade.validatorMaxSilentBlocks` |
| Max pending transactions per account | 8 | `maxPendingPerAccount` |
| Switched off: block time, round, transactions | 8 s, 3 blocks (24 s), 2,500 | `throughput.*` |
| After block 124,948: fee per byte, bytes per block | 5 thoughts, 2 MB | `fees.*` |
| After block 168,148: history epoch | 10,800 blocks | `storage.epochBlocks` |
| After block 200,548: storage pledge, filled, proof valid | 100 MB–2 GB, 70%, 450 blocks | `storage.pledge.*` |
| After block 168,148: private withdrawal delay | 450 blocks | `privacy.minDelayBlocks` |
| Allowed clock drift for block timestamps | 15 s | `maxClockDriftMs` |
| Follower sync interval | 3 s, up to 200 blocks or 16 MB per request | `server.ts` |
| Devnet block time | 1 s | `COGITO_DEV_FAST=1` |
