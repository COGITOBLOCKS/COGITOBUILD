# Private transfers

**Live on the testnet after block 168,148 (planned for about 6 January 2027, 20:00 UTC: 7 January, 12 AM in Dubai).** `PARAMS.privacy.fromHeight` is 168,148: until that block deposits and withdrawals are refused. Every node needs version 0.7.0 and the private-pool program before the first upgrade height, block 124,948 ([the January 2027 upgrade](UPGRADE-2027-01.md)). Testnet only: the
proof system is young and no one has audited this circuit.

## What it gives

Coins go into a pool and come out to another address, and the chain cannot tell which deposit a withdrawal took. It
stays post-quantum: the proofs are STARKs (hashes only, no elliptic curves), and the notes for viewing keys use ML-KEM.

## How it works

- **Pools of fixed amounts.** `poolUnits` holds one amount per pool: 10, 100 and 1,000 COGITA. Every deposit and
  withdrawal in a pool moves exactly that amount, so amounts link nothing.
- **Deposit.** `private_deposit {pool, commitment, note?}`, signed with the account's root key. The amount leaves the
  account and the commitment joins the pool's tree. The commitment is a Poseidon2 hash of a secret note that only the
  depositor holds. A pool holds up to 2^20 deposits.
- **Roots.** After each block with deposits, every node works out the pool's new tree root and keeps the last
  `rootsKept` of them. They are part of the state root.
- **Withdrawal.** `private_withdraw {pool, root, nullifier, to, proof}`. The proof (Plonky3, `native/private`) shows that
  the sender knows the note of some deposit under `root`, that `nullifier` belongs to that note, and it is bound to the
  chain, the pool, `to` and the sending account, so no one can copy it to another recipient. The nullifier can be spent
  once.
- **Delay.** The root must be at least `minDelayBlocks` old (450 blocks, an hour of 8-second blocks), so a withdrawal
  cannot follow its deposit straight away.
- **Fee.** Only the fee per byte (`PARAMS.fees`). A withdrawal pays it out of the pool amount, so it can come from a new
  account with no coins. A proof is about 220 KB, which makes the fee about 2.3 COGITA at 5 thoughts a byte. The fee per
  byte starts on the testnet after block 124,948, before private transfers, so every withdrawal pays it and a block
  holds at most 2 MB of transactions: about 4 withdrawals, since a proof counts as about 450 KB of hex.
- **Viewing keys.** A deposit may carry its note sealed for a viewing key (`note`, up to 1,300 bytes): ML-KEM-768, a
  SHAKE256 keystream and an HMAC-SHA3-256 tag. Whoever holds the key can see which deposit is whose, for example an
  auditor; no one else can.

## The circuit

One Poseidon2 permutation per row (width 16, KoalaBear field), 256 rows: row 0 makes the nullifier, row 1 the leaf, rows
2 to 21 climb the 20 levels of the tree, with a bit column that picks left or right. It uses no lookup arguments, because
Plonky3's zero-knowledge mode has an open issue with them. The proofs are made with hiding FRI commitments.

## Measured (4-core Xeon)

| Pool size | Tree root | Make a proof | Check a proof | Proof |
|---|---|---|---|---|
| 1,000 | 18 ms | 0.15 s | 28 ms | 221 KB |
| 100,000 | 0.5 s | 0.4 s | 24 ms | 225 KB |
| 1,000,000 | 4.1 s | 3.8 s | 59 ms | 223 KB |

The root is worked out from all deposits after each block that adds some, so past about 100,000 deposits it needs to be
kept up to date one leaf at a time instead.

## Running it

```
cargo build --release --manifest-path native/private/Cargo.toml
```

Every node running version 0.7.0 needs the program, because private transfers have a start height (block 168,148). It must be built from the Plonky3 commit that
`PARAMS.privacy.revision` pins, or the node refuses to start. `COGITO_PRIVATE_BIN` points to it elsewhere.

The wallet tool, `src/tools/private.ts`:

```
COGITO_PRIVATE_SEED=<seed> npx tsx src/tools/private.ts deposit --node <url> --pool 0 --note note.json [--viewer <public key>]
npx tsx src/tools/private.ts withdraw --node <url> --note note.json --to <address>
npx tsx src/tools/private.ts viewkey --out view.json
npx tsx src/tools/private.ts open --key view.json --sealed <hex>
```

The note file is the only way to get the coins back. The node serves `/api/private`, `/api/private/pool/<n>`,
`/api/private/pool/<n>/leaves` and `/api/private/nullifier/<hex>`.

## Limits

- Unaudited circuit, and a young zero-knowledge mode in Plonky3: testnet only.
- Privacy needs many deposits in a pool and time between deposit and withdrawal. With few users it is weak.
- About four withdrawals fit in a 2 MB block.
