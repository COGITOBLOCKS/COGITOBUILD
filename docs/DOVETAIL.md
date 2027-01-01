# Dovetail signature proofs

**Live on the testnet after block 124,948 (planned for about 2 January 2027, 20:00 UTC: 3 January, 12 AM in Dubai).** `PARAMS.dovetail.fromHeight` is 124,948: up to that block the chain works exactly as before. Every node needs version 0.7.0 and this program before then ([the January 2027 upgrade](UPGRADE-2027-01.md)). Unaudited research code: testnet only.

## What it does

From the block after `fromHeight`, the validator may fold the ML-DSA-87 signatures of a block into one
[Dovetail](https://github.com/a16z/dovetail) proof. The proof shows that each of those transactions carries a valid
FIPS 204 ML-DSA-87 signature over its signing bytes, under the key the chain holds for it. In the block:

- each folded transaction keeps `"@"` and its own hash in place of its 4,627-byte signature, so wallets and the
  explorer find it by the same hash as before;
- the block carries the proof in `sigProof` (about 110 KB for any count from 256 to 65,536 signatures);
- `txRoot` covers every transaction without its signature, and its hash (`COGITO_TXROOT_V3`), so nothing a
  transaction says can be changed without breaking the block.

Public keys are already stored once: an account's first transaction carries its key, and later ones name it.

The validator folds only when a block has at least `minSignatures` (25) ML-DSA-87 signatures. ML-DSA-65 and
Falcon signatures, and batched mining answers (`PARAMS.batching`), keep their own. If Dovetail cannot make a proof,
the block keeps every signature and the chain carries on. Dovetail proves only powers of two from 256 to 65,536, so
the records are padded by repeating the first one; every node pads the same way.

## The Dovetail program

`native/dovetail` is a small Rust program around Dovetail at a pinned revision. The node runs it once per block,
to prove or to check. Build it with Rust 1.99.1:

```sh
cargo build --release --manifest-path native/dovetail/Cargo.toml
```

The node looks for `native/dovetail/target/release/cogita-dovetail`, or the path in `COGITO_DOVETAIL_BIN`. Once
`fromHeight` is set, a node without the program does not start, because it could not check the blocks.

## The original signatures

While Dovetail is unaudited, the validator keeps the original signature of every folded transaction for an hour
(`keepOriginalSignaturesMs`), in `data/original-signatures`, and serves them at
`/api/block/<height>/original-signatures`. A node started with `COGITO_KEEP_ORIGINAL_SIGNATURES=1` fetches them for each
new block, checks each signature on its own against the block (it must give the transaction the hash the block names,
and be valid for the key the chain holds), keeps them for the same hour, and logs a warning if any does not check.

## Versions and going back

- Each block with a proof names its Dovetail version in `sigProofVersion`, and it must be the version
  `PARAMS.dovetail.versions` gives its height. A new version is added there at an announced height, never in place
  of an old one.
- Every version pins one Dovetail git commit (`revision`). The program prints the commit it is built from
  (`cogita-dovetail --revision`), and the node refuses to start if it differs. A test checks that `Cargo.toml`,
  `Cargo.lock`, the program and `params.ts` all name the same commit.
- A node keeps every version's program (`native/dovetail` for version 1, `native/dovetail-v2` and so on after it), so
  old blocks always check.
- `PARAMS.dovetail.untilHeight` switches proofs off again from an announced height: blocks go back to plain
  signatures, and old blocks with proofs stay valid.
- Before any switch, check the whole saved chain with the new build: `npx tsx src/tools/verify-proofs.ts`.
- New Dovetail releases at github.com/a16z/dovetail need watching; take one only as a new version, after the check above.

## Before switching it on

- Dovetail is an unaudited research release. Use it on the testnet only.
- Every node must run the same Dovetail revision: a proof checks only under the revision that made it.
- Proving takes the validator's CPU for part of each block time, and the node waits for it. Measure on the
  validator's own machine first: `npx tsx scripts/dovetail-bench.ts 1000 10000`.
- Set `fromHeight` above the current height, give every node time to upgrade, and never change it once reached.
