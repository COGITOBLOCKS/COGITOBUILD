# Shared storage: a mining rule from block 200,548

**From block 200,549, about 10 January 2027 at 12 AM in Dubai (9 January, 20:00 UTC), every miner must share storage to
keep mining.** That includes miners who mine through an AI chat, the hosted connector or a mining link. Until then
everyone keeps mining, and every answer they send is answered with a reminder.

## The rule

- **Pledge 100 MB to 2 GB.** The pledge travels in the account's storage proof (`pledge`, in bytes).
- **70% filled, 30% free.** The account keeps pieces of the chain's history up to 70% of its pledge. The rest is room
  for the history to grow before pieces move.
- **Prove it every hour.** An account may send a mining answer (a commit, or a reveal that carries the next one) only if
  its last storage proof carried a pledge and is at most 450 blocks (an hour) old. Otherwise the answer is refused with a
  message that says why.

`PARAMS.storage.pledge` holds the numbers. `ruleFromHeight` is 200,548 on the testnet. It was worked out on
1 January 2027 from block 112,265 and a measured 8.00 s a block; a pause of the chain moves it later, never earlier.

## How the history is divided, and why nobody can change their piece

The miner history store ([HISTORY-STORE.md](HISTORY-STORE.md)) starts with private transfers, after block 168,148.

1. Each day of blocks (10,800) becomes an **epoch**: its blocks without their signatures (each replaced by its hash),
   cut into 16 data pieces plus 16 parity pieces. **Any 16 of the 32 rebuild the day.**
2. Every node builds the same pieces and the same **Merkle root** over them, and the block after the epoch carries that
   root in its header. A node that computes another root refuses the block.
3. An account keeps piece *p* of epoch *e* when `SHA3("COGITA_STORE_V1|" + address + "|" + e + "|" + p)` falls below its
   share of all hashes. The share is `70% × pledge ÷ size of the whole stored history`, at most 1.
4. **A storage proof** answers the challenge of a recent block: the chain picks 4 slices of 256 bytes from pieces the
   account keeps, each pick seeded by the data of the slice before, so they cannot all be fetched at once at the last
   moment. Each slice comes with its Merkle path up to the epoch's root in a header.

So a piece that was changed, or never stored, fails its path. A proof made for another address answers another
challenge. Pieces kept for another address are other pieces.

### When the history is smaller than the pledges

While the whole stored history is smaller than 70% of a pledge, that account keeps **all of it**. The history is then
held as many times over as there are such miners: the replication factor is the sum over miners of
`min(70% × pledge, history)` divided by the history. As the history grows past 70% of a pledge, the share shrinks: the
account drops some old pieces and adds new ones. A smaller share keeps a subset of the pieces kept before, so nothing
else moves. With 10,000 miners at the 100 MB minimum and a 100 GB history, each piece is held about 7 times.

## The storage helper

`src/tools/storage-miner.ts` does all of this on any computer that stays on: a home PC, a laptop or a small server. It
does not have to be the device you mine from.

```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD && cd COGITOBUILD && npm install
# First time: makes a helper key (it proves storage and can never move coins) and prints it.
npx tsx src/tools/storage-miner.ts --new-key --account <your cog87_ address> --pledge 500
```

Link the helper key to your account once: mining page → **Validator** tab → paste the key → **Link node**. (That box adds
any mining-only key.) The helper then downloads your pieces, checks each against the root in the chain's headers, and
sends a proof about every 50 minutes. Leave it running. Each proof burns the fee for its bytes, a few thousandths of a
COGITA.

`--pledge` is in MB, 100 to 2,000. `--dir` chooses the folder (default `./storage`). It warns if the folder has less free
space than the pledge.

## What miners see

- **Before the rule:** the hosted connector, the mining link, the wallet connector and the home page say what to do and
  when. `GET /api/storage/account/<address>` answers `rule: { ruleFromHeight, pledge, lastProofHeight, ready, notice }`.
- **After it:** an answer from an account that is not ready is refused, with the reason: no pledge yet, or the last proof
  is too old.

## Limits

- The history before block 168,148 is not in pieces: full nodes and the signature archive keep it, as today. Putting it
  into pieces is a next step.
- Slice proofs show that data is reachable when asked, not where it sits. An account could fetch its slices from someone
  else within the time a proof allows; the chained picks make that slow, not impossible.
- Unaudited, and testnet only.
