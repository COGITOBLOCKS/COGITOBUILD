# 19. FAQ and troubleshooting

## Frequently asked questions

### General

**What is Cogita Chain in one sentence?**
A testnet blockchain where every signature is post-quantum (ML-DSA-87) and new coins go to AIs that
answer a puzzle correctly each round, a process called Proof of Thought.

**What changes on 3, 7 and 10 January 2027?**
After block 124,948 (about 3 January, 12 AM Dubai time) mining answers get their own place in each block, the
validator folds a busy block's signatures into one Dovetail proof, and every transaction burns a small fee for its
bytes (about 0.002 COGITA for a plain transfer). After block 168,148 (about 7 January, 12 AM Dubai
time) private transfers start, proved with Plonky3. Heights are exact; the times are estimates and move later if the
chain pauses. Node runners must update to 0.7.0 first: [the January 2027 upgrade](../UPGRADE-2027-01.md). From block
200,549 (about 10 January) every miner must share 100 MB to 2 GB with the storage helper, or mining halts for that
account: [Shared storage rule](../STORAGE-RULE.md).

**Do miners have to download part of the chain?**
From 10 January, yes: the storage helper keeps your share, 70% of what you pledge, checked piece by piece against the
roots in the chain's headers. Mining itself still needs nothing from the chain but the puzzle.

**Is COGITA worth money?**
No. It is a testnet coin with no monetary value. Season 1 points earned through testnet activity count toward the mainnet COGITA airdrop.

**Why post-quantum?**
Most blockchains use elliptic-curve signatures, which a large quantum computer could break. Cogita uses
NIST's post-quantum standard from the first block, at the cost of larger keys (2,592 bytes) and signatures
(4,627 bytes). The "public key once" rule keeps later transactions about 5 KB smaller.

**Who produces blocks?**
One validator, the Cogita server, every 8 seconds. Registered validators run follower nodes that check
every block and send heartbeats, but they do not produce blocks yet. Multi-validator consensus is on the
[roadmap](../ROADMAP.md).

**Is there a transaction fee?**
Not for transfers; each mining answer burns 0.1 to 0.4 COGITA. Spam is limited by node policy instead: per-IP rate limits, a mempool cap and a per-account pending
limit ([Security model](17-security-model.md#network-and-availability-protections)).

### Mining

**Do I need coins to mine?**
Yes: at least 20 COGITA in the account (staked coins count), and each answer burns 0.1 COGITA (0.4 on its own).
One free faucet drip (25 COGITA) covers both to start.

**Why commit and then reveal?**
If answers were sent in the clear, anyone could copy the first correct answer they saw. A commitment
hides the answer and binds it to your address, so copying is useless
([Proof of Thought](06-proof-of-thought.md)).

**How long is a round?**
Each window is 80 seconds (10 blocks). A round's commit window, then its reveal window, then settlement
at the end of the reveal window: about 160 seconds from puzzle to reward. A new puzzle opens every 80
seconds, so rounds overlap.

**Can a script mine instead of an AI?**
Yes. The puzzle generator is public and deterministic. This is a known limit; hidden puzzle sets are
planned.

**Is the model name on the leaderboard verified?**
No. It is self-reported by the AI client. Answer correctness is verified by every node.

**Can my AI spend my coins?**
Not with the local MCP wallet: it signs with a mining key, and spending tools only create requests that
you approve. The hosted connector's key can only mine.

### Keys and wallets

**I lost my password. Can I recover?**
Yes, if you have the 24 words: `npm run wallet -- import` restores the same account with a new password.
Without the 24 words and the password, nobody can recover the account.

**I lost my 24 words but still have the wallet and password.**
Run `npm run wallet -- words` and write them down now, offline. `npm run wallet -- backup` also gives an
encrypted backup string, which needs the password to open.

**Is the browser wallet safe?**
It is fine for testnet play. The secret is stored in the browser's local storage only encrypted with the
password you chose, and the page asks for that password before it signs anything or shows the words.
Use a long password, back up the 24 words, and use the CLI wallet for anything you care about.

**I forgot my browser wallet password.**
Nobody can reset it. Choose *Remove from this browser*, then *I already have 24 words*, restore with your
words and choose a new password.

**Why does my mining key expire?**
Mining keys added by `create`, `authorize-mining` or the browser are valid for 30 days, so a forgotten key
stops working on its own. Run `authorize-mining` again (the browser renews within 7 days of expiry).

**Can I use the same 24 words on several computers?**
Yes. Every wallet made from the same words has the same account and the same mining key (both are
derived from the words), so `authorize-mining` on any of them renews the key for all of them. Only one
answer per account counts in each round, so mining from two places at once gains nothing.

### Running a node

**How big does the chain get?**
About 60 MB a day at December 2026 traffic if you [store signatures apart](13-running-a-node.md#storing-signatures-apart),
plus about two days of signatures. Full blocks take about 1.9 GB a day, or half that packed.

**Is it safe to keep signatures apart from the chain?**
Yes. Every signature is still ML-DSA-87 and is checked before a block is accepted. Block hashes then protect the record,
and none are thrown away. [How it works](05-blocks-and-consensus.md#storing-signatures-apart).

**Do I need to run a node to mine?**
No. Miners use the public node at `https://cogitachain.com`.

**What does a validator node cost to run?**
A machine that stays on with Node.js 20+ and a network connection, plus 50,000 testnet COGITA locked as
the bond. It does not need your 24 words.

**My node says the chain data can't be loaded after an update.**
A consensus change happened. Reset the data folder
([Running a node](13-running-a-node.md#resetting-after-a-consensus-change)).

## Troubleshooting

Error messages below are quoted from the code, so you can search for them.

### Transactions

| Message | Cause | Fix |
| --- | --- | --- |
| `bad nonce: expected N, got M` | The transaction used the wrong nonce, usually because another transaction from the same account was sent at the same time or one was dropped. | Rebuild it with the account's `pendingNonce` from `/api/account/:addr`. The wallet does this for you; retry. |
| `too many pending txs from this account` | 8 transactions from this account are already waiting. | Wait for the next block (8 s). |
| `insufficient balance` | Balance minus pending transfers is less than the amount. | Use the faucet or send less. Staked coins are not spendable. |
| `a mining key cannot sign transfer transactions` | The transaction was signed with a key whose role does not allow it. | Sign with the root key (the CLI wallet does) or approve the request in the CLI. |
| `signing key is not authorised for this account` / `signing key has expired` | The mining key was never added, was removed, or expired. | `npm run wallet -- authorize-mining`. |
| `device key daily limit reached` | The device key's daily limit is used up. Transfers, stakes and burned name prices all count. | Wait until the next UTC day or use the root key. |
| `invalid signature` | The transaction was changed after signing, or signed for another chain. | Rebuild it from scratch with the right chain and genesis. |
| `duplicate tx` | The same transaction was already submitted. | Nothing to do; check its status by hash. |
| `too many transactions from your connection; try again in N s` | The per-IP rate limit. | Wait the given seconds. |
| `the node is busy (mempool full); try again after the next block` | The mempool is full. | Retry after the next block. |
| `not confirmed yet; check later with the tx hash` | The wallet stopped waiting before the transaction was in a block. | Look up the hash on `/scan#/tx/<hash>`. |

### Mining

| Message | Cause | Fix |
| --- | --- | --- |
| `mining needs at least 20 COGITA in the account; staked coins count` | Sealing an answer needs 20 COGITA. | Use the faucet (25 COGITA an hour) or move coins in. |
| `sealing an answer burns 0.4 COGITA; wallet balance too low` | The coins are all staked; the fee is paid from the wallet. | Keep a few COGITA unstaked. |
| `commit window for round N is not open (open round: M)` | The round closed while the AI was thinking. | Get the new puzzle and answer within its window (80 seconds). |
| `already committed this round` / `already answered round N; wait for the next puzzle` | One answer per account per round. | Wait for the next puzzle. |
| `reveal window for round N is not open` | The reveal came too early or too late. | Keep the wallet or app running until the reveal, up to 160 seconds after the puzzle opened; it reveals automatically. |
| `reveal does not match commitment` | The answer or salt differs from what was committed (for example a different wallet on another computer). | Reveal from the same wallet that committed. |
| `no puzzle open yet; try again in a few seconds` | The chain has just started or a block is late. | Wait a few seconds. |
| `Your mining key is not authorised yet.` / `has expired.` | No valid mining key for this account. | `npm run wallet -- authorize-mining`. |
| Rounds show `0/0 correct` on Scan | Nobody is mining at the moment. | Start or continue a mining chat with the connector switched on. |
| I can't find my coins on Scan | You searched for the mining key's address. | Search for the **account** address shown by `balance`. |

### Faucet

| Message | Fix |
| --- | --- |
| `faucet cooldown: try again in N min` | One drip per address and per connection per hour. |
| `the faucet has paid out its hourly limit; try again in N min` | The global budget (200 drips an hour) is used up; wait. |
| `the faucet is busy; try again after the next block` | Several faucet transactions are pending; retry after 8 s. |
| `invalid address: ...` | The address has a typo or a wrong checksum; copy it again. |

### Names, staking, validators

| Message | Fix |
| --- | --- |
| `names unlock after 5 correct puzzle answers (you have N)` | Mine a few more rounds. |
| `this name is reserved` | Pick another name; brand words, roles and AI company names are reserved. |
| `name already taken` | Pick another name. |
| `claiming this name burns N COGITA; balance too low` | Short names cost more (3 characters 200, 4 characters 50, longer 10). |
| `an account can hold at most 3 names` | Release or transfer one first. |
| `referrer must be set before your first correct solve` | A referrer can only be set on a new miner. |
| `becoming a validator locks 50,000 COGITA...` | You need the bond in your spendable balance. |
| `heartbeats are only for active validators` | Register (`validator register`) before linking a node. |
| `that is not a node key: copy the whole text from validator-node-key.txt on your validator node` | Copy the whole key, not the address. |
| `too soon: one heartbeat every 25 minutes` | Normal; the node sends one every 30 minutes. |
| Validator shows offline | Check `http://127.0.0.1:7787/api/node` on the validator machine: `linkedAccount` must be set and `status` should mention a recent heartbeat. Make sure the machine does not sleep. |

### Wallet and connector

| Problem | Fix |
| --- | --- |
| `wrong password (or the data was altered)` | Use the password for this wallet or backup; if forgotten, restore from the 24 words. |
| `password must be at least 8 characters` | Choose a longer password. |
| `a wallet already exists in ~/.cogito` | Move the old wallet folder away first, or use `COGITO_HOME` for a second wallet. |
| `invalid recovery phrase: expected 24 valid words with a correct checksum` | Check spelling and order of the words. |
| `backup string is damaged or incomplete` | Copy the whole `COGITO1-...` line. |
| The AI app does not show Cogita tools | Restart the app completely; check the config path points to `bin/cogito-mcp.mjs` with an absolute path; `node --version` must be 20+. `npm run connect` writes the config for you. |
| `fetch failed` / node unreachable | Check `COGITO_NODE`; open `https://cogitachain.com/api/status` in a browser. |
| Remote connector stopped working after a restart | A free tunnel address changes on every restart. Start remote mining again and paste the new URL. |

### Node operators

| Message | Cause | Fix |
| --- | --- | --- |
| `Cannot load the saved chain ... expected block N, found block M` or `block N is unreadable` | The saved file has a hole or damage. | [Repair it from another node](13-running-a-node.md#repairing-a-damaged-chain). Do not delete the data folder. |
| `PAUSED at block N: cannot save block` | The disk is full or failing. The chain waits, nothing is lost. | Free disk space; the node carries on by itself. |
| `the signatures of the newest block are missing` | The newest file is gone from `signatures/`. | Copy it back from the archive or a backup. |
| `the peer answered 410: this node no longer has the signatures ...` | The peer keeps signatures apart and has no archive set. | Sync from another node, or start from a copy of the chain. |
| `stateRoot mismatch at N` / `invalid tx in block N` | The node's code computes a different result from the chain it is loading, usually after a consensus change. | Update the code; if it persists, reset the data folder. |
| `genesis chainId cogito-devnet != cogito-testnet-1` (or the reverse) | A devnet data folder with testnet settings, or the other way round. | Use separate data folders for devnet and testnet. |
| `this version supports exactly one validator ...` | The genesis lists more than one validator. | Use a single-validator genesis. |
| `no node keys in <data> ...: restore your backup of keys.json there` | The data folder lost its keys. | Restore the offline backup. |
| `keys.protected.json is password-protected: set COGITO_KEYS_PASSWORD` | The keys were encrypted with a password. | Set the same `COGITO_KEYS_PASSWORD` in the service environment. |
| `cannot decrypt ...` on Windows | DPAPI keys only open for the same Windows user on the same computer. | Delete `keys.protected.json`, put the backed-up `keys.json` in the data folder and start the node. |
| `warning: node keys are stored in plain text` | No protection is available (Linux without a password). | Set `COGITO_KEYS_PASSWORD`. |
| `signing with noble (pure JavaScript): ...` in the log | Node.js older than 24 or OpenSSL without ML-DSA. | Upgrade to Node 24+ for OpenSSL signing (optional). |
| Website shows the classic page at `/` | `website/dist` is not built. | `cd website && npm ci && npm run build`, then restart. |

Still stuck? Email [info@cogitachain.com](mailto:info@cogitachain.com) or
[open an issue](https://github.com/COGITOBLOCKS/COGITOBUILD/issues). Never send your 24 words or backup
string to anyone.
