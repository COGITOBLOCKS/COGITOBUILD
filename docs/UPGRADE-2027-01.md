# Node upgrade, January 2027: Dovetail, batching and private transfers

**Every node must run version 0.7.0, with the Dovetail and private-pool programs built, before block 124,948.**
That covers the main node, every testnet validator node and every follower.

| Upgrade | Applies to every block after | Planned for |
| --- | --- | --- |
| Dovetail signature proofs, batched mining answers and the fee per byte | **124,948** | about Jan 2, 2027, 20:00 UTC (Jan 3, 12:00 AM in Dubai) |
| Private transfers with Plonky3 proofs and the miner history store | **168,148** | about Jan 6, 2027, 20:00 UTC (Jan 7, 12:00 AM in Dubai) |
| Shared storage as a mining rule: every miner | **200,548** | about Jan 9, 2027, 20:00 UTC (Jan 10, 12:00 AM in Dubai) |

The heights were worked out on Jan 1, 2027 at 15:49 UTC from block 112,265 and the chain's measured pace of one
block every 8.00 seconds. A height is exact; the time is an estimate. If the chain pauses, the switch comes later
than planned, never earlier. The home page and `GET /api/status` (field `upgrades`) count down to the next one from the
chain's real height.

## What happens to a node that is not updated

A node older than 0.7.0 does not know these rules. It keeps following the chain until block 124,948, then refuses
block 124,949 and stops there. Updating it later is enough to catch up: it checks the new blocks and carries on.

Version 0.7.0 itself does not start without both programs, because it checks for them as soon as a start height is
set. Its log says so, and says where to build them.

## How to update

### Testnet validator node (the one-command installers)

Run the same installer again. It updates the code, installs Rust if it is missing, and builds both programs. The first
build takes several minutes.

- **Mac and Linux:** `curl -fsSL https://cogitachain.com/downloads/cogita-validator.sh | bash`
  (Linux needs a C compiler: `sudo apt install build-essential`).
- **Windows:** download `cogita-validator-windows.cmd` from [/validators](https://cogitachain.com/validators) and
  double-click it. The first time it also installs the Microsoft C++ build tools that Rust needs, a large download.

### Any other node

```bash
git pull
npm install
cargo build --release --manifest-path native/dovetail/Cargo.toml
cargo build --release --manifest-path native/private/Cargo.toml
# then restart the node
```

Rust 1.99.1 or newer is needed (Dovetail asks for it) ([rustup.rs](https://rustup.rs)). A Docker image built from the repository's
`Dockerfile` builds both programs on its own.

## How to check

The node's log, at start and once an hour while an upgrade is coming (every 25 blocks in the last hour):

```
upgrade: Dovetail signature proofs, batched mining answers and the fee per byte start after block 124948, in 12683 blocks (about 28 hours at 8 s a block). This node is ready.
```

`This node is NOT ready` means a program is missing. A follower also compares itself with the node it follows every
10 minutes, and writes `UPGRADE NEEDED` if that node runs a newer version or other heights.

`GET /api/status` answers `nodeVersion: "0.7.0"` and an `upgrades` list with `fromHeight`, `live` and `blocksLeft`.

## What changes

- **Batched mining answers** ([details](guide/05-blocks-and-consensus.md)): answers get their own places in a block,
  and their signatures may be deleted once they are 7 days old. Until then every node keeps and checks them.
- **Dovetail signature proofs** ([details](DOVETAIL.md)): the validator may fold the ML-DSA-87 signatures of a block with
  25 or more of them into one proof of about 110 KB. Dovetail is pinned to commit `fe0def4a`; the validator keeps the
  original signatures for an hour.
- **Fee per byte** ([details](guide/04-transactions.md#fee-per-byte-testnet-after-block-124948)): every transaction burns
  5 thoughts for each byte of it but its signature. *Measured:* about 0.002 COGITA for a plain transfer, about 0.03 for an
  account's first (it carries the public key), about 0.002 for a validator heartbeat. Blocks hold at most 2 MB of
  transactions and a memo at most 64 bytes. It starts with the first upgrade so it can be seen working before private
  transfers depend on it. **Validators: keep a little COGITA unstaked in your account**, because heartbeats pay the fee
  from the spendable balance, and a validator whose heartbeats are refused is removed after 2 days of silence.
- **Private transfers** ([details](PRIVATE-TRANSFERS.md)): pools of 10, 100 and 1,000 COGITA, withdrawals proved with a
  Plonky3 STARK (about 220 KB), at least 450 blocks (an hour) after the deposit's tree root.

- **Miner history store** ([details](HISTORY-STORE.md)): from block 168,148 each day of blocks becomes 32 erasure-coded
  pieces with their root in a header. Nodes serve the pieces to miners.
- **Shared storage rule** ([details](STORAGE-RULE.md)): after block 200,548 a mining answer is refused unless the account
  proved, in the last 450 blocks, that it keeps 70% of a 100 MB to 2 GB pledge in pieces. **Miners, chat miners
  included: run the storage helper before then.** Validator heartbeats pay no fee for their bytes.

Not switched on by this release: bigger blocks (2,500 transactions) and the paid storage reward.
Each keeps its own switch.

Dovetail and the private-pool circuit are unaudited research code. They run on the testnet only.
