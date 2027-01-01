# Miner history store

**Live on the testnet after block 168,148** (about 7 January 2027, 12 AM in Dubai), with private transfers. From block 200,549 (about 10 January) keeping a share of it is **a mining rule for every miner**: a pledge of 100 MB to 2 GB, 70% filled, proved every hour ([Shared storage rule](STORAGE-RULE.md)). The paid storage reward (`rewardFromHeight`) stays off.

## Why

So that a full copy of the chain's history always exists, spread over many miners, even if the validator and the
archive nodes are gone.

## How it works

- **Epochs.** Every `epochBlocks` blocks (a day of 8-second blocks) make an epoch. The first block after it carries, in
  its header, `history`: the Merkle root over the epoch's pieces, and their sizes. Every node works it out from the
  blocks it has and refuses a wrong one.
- **Pieces.** The epoch's blocks, without their signatures (what every node keeps), one after another, cut into 16
  data pieces and 16 parity pieces (Reed-Solomon, `src/core/erasure.ts`). Any 16 of the 32 rebuild the epoch.
- **Who keeps what.** An address keeps a piece when a hash of the address, the epoch and the piece falls within
  `holdPercent` (1%). So a miner keeps about 1% of the history, and each piece is kept by about 1% of the miners.
- **Proof.** A `storage_proof` transaction answers the challenge of one of the last 5 blocks: from that block's hash,
  the chain picks 4 slices of 256 bytes among the pieces the address keeps, each pick depending on the data of the slice
  before, so they are read one after another. The transaction carries the slices and their Merkle paths; nodes check
  them against the roots in the headers. A hash and a path alone would prove nothing: anyone can compute those.
- **Reward.** One proof per account every `proofEveryBlocks` (10 minutes) earns `rewardUnits` (1 COGITA). It is an
  optional role: mining answers never need it, so people who mine from a chat or through the hub lose nothing.
- **Trial weeks.** Until `rewardFromHeight`, proofs are checked and counted but not paid.

## Running a store

```sh
COGITO_STORAGE_SEED=<64-hex seed of the root key or a mining key> npx tsx src/tools/storage-miner.ts --node https://<node> [--account cog87_…]
```

It downloads the account's pieces (`/api/storage/epoch/<e>/piece/<p>`), checks each against the header root, keeps
them in `./storage`, and sends a proof whenever one is due. `/api/storage` and `/api/storage/account/<address>` show
the epochs and an account's pieces and proofs.

## Limits

- Timing cannot stop a miner from fetching a few slices from someone else who keeps them. The proofs show that copies
  exist, not where each one is.
- Nodes build each epoch's pieces in JavaScript when the epoch ends. That is fine for the testnet's blocks today; with
  full 2,500-transaction blocks, an epoch would be gigabytes, and this work should move into the Rust program first.
