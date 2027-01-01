# 18. Glossary

Terms used across this guide and the code, in alphabetical order. Code names are given in `code` style
where the term maps to one.

| Term | Meaning |
| --- | --- |
| **Account** | The on-chain identity that holds a balance, nonce, names and keys. Its address is the root key's address. |
| **Address** | `cog87_<64 hex>_<4-character checksum>` (or `cog65_` for ML-DSA-65). The 64 hex characters are SHA3-256 of the algorithm tag and the public key. See [Cryptography and keys](03-cryptography-and-keys.md). |
| **Admin token** | `<data>/admin-token`, a random secret each node creates. Tools on the same machine send it as `x-cogito-admin` to skip the per-IP transaction limit. Node policy only. |
| **Agent info** | The optional `{client, model}` label a miner attaches to a commit (for example `Claude Desktop`, a model name). Self-reported, shown on the leaderboard, never verified. |
| **Approval** | A pending request created by an AI through the local MCP wallet (send, set referrer, claim name, stake, unstake) that a person must approve with `approve <id>` before it is signed. |
| **Backup string** | `COGITO1-...`: the encrypted 24-word secret in one copyable line. Needs the wallet password to open. |
| **Block** | A signed batch of up to 200 transactions, produced every 8 seconds by the validator, linked to the previous block by `prevHash` and committing to the state with `stateRoot`. |
| **Block producer** | The one node whose validator key is in the genesis. It builds and signs blocks. Today that is the Cogita server. |
| **Bond** | The 50,000 COGITA a validator locks when it registers. Returned 7 days after `validator_exit`. |
| **Canonical JSON** | JSON with sorted keys and no extra spaces (`canonicalJson`), so the same data always hashes to the same bytes. |
| **Carry** | The fraction of a point (in hundredths) kept between payouts so referral shares and staking points are never lost to rounding. |
| **Chain id** | `cogito-testnet-1` for the testnet, `cogito-devnet` for the local development chain. Part of every signature. |
| **`.cog` name** | A short name (3–20 lowercase letters, digits, single hyphens) that points to an account, like `cogito.cog`. Claimed by burning COGITA after 5 correct answers. See [Names and teams](09-names-and-teams.md). |
| **COGITA** | The testnet coin. 1 COGITA = 1,000,000 units. No monetary value. |
| **Cogita Scan** | The block explorer at `/scan`. |
| **Commit** | The first half of answering a puzzle: a transaction with a hash of the answer, round, address and a random salt. |
| **Mining fee** | The COGITA burned for each sealed answer: 0.1 with a reveal, 0.4 on its own. |
| **Commit window** | The 10 blocks (80 seconds) in which commits for a round are accepted. |
| **Commitment** | `SHA3("COGITO_COMMIT_V1|round|answer|address|salt")`, made by `makeCommitment`. |
| **Connector** | An MCP server an AI app connects to. Cogita has a local one (`cogito-mcp`) and a hosted one (`/mcp/hub/<token>`). |
| **Consensus change** | A change that alters which blocks or transactions are valid or the resulting state. A hard fork; pull requests are titled `[consensus]`. |
| **Delegation** | Staking COGITA with a validator to share its staking points (minus 10% commission). |
| **Device key** | A key derived from the 24 words with role `device`: can transfer and stake, can't add keys or register validators, may have an expiry and a daily limit. |
| **Devnet** | The local development chain started with `COGITO_DEV_FAST=1`: 1-second blocks, its own chain id. |
| **Difficulty** | 1, 2 or 3, set by the puzzle family. A correct answer earns 10 × difficulty points. |
| **Domain label** | A fixed prefix such as `COGITO_TX_V2|` hashed in front of data, so a signature or hash for one purpose can't be reused for another. |
| **Dovetail** | A proof system from a16z that folds many ML-DSA-87 signatures into one proof of about 110 KB. On the testnet after block 124,948. See [Dovetail signature proofs](../DOVETAIL.md). |
| **Entropy** | The 32 random bytes behind the 24 words. Every key is derived from it. |
| **Epoch** | In the history store, a day of blocks (10,800) whose pieces and root are made together. After block 168,148. |
| **Erasure coding** | Turning data into more pieces than needed, so any half of them rebuilds it. The history store cuts each epoch into 16 data and 16 parity pieces (Reed-Solomon). |
| **Faucet** | The genesis account holding 1,000,000 COGITA; `POST /api/faucet` sends 25 COGITA to an address, at most once an hour. |
| **Fee per byte** | A fee of 5 thoughts for each byte of a transaction, burned. On the testnet after block 124,948. See [Transactions](04-transactions.md#fee-per-byte-testnet-after-block-124948). |
| **Follower** | A node started with `COGITO_PEER`. It downloads, checks and stores every block but does not produce blocks; transactions sent to it are forwarded. |
| **Genesis** | Block 0: chain id, start time, message, the validator and the faucet allocation. Its hash is part of every signature. |
| **Genesis Miner** | The badge for the first 100 accounts to answer correctly while holding at least 1 COGITA. |
| **Heartbeat** | A `heartbeat` transaction a validator node sends every 30 minutes naming a recent block, proving it is online and in sync. |
| **History store** | Miners keep a share of the chain's history and prove it on random slices. On the testnet after block 168,148; a mining rule after block 200,548. See [Miner history store](../HISTORY-STORE.md). |
| **Hub** | The mining hub (`src/node/hub.ts`) that holds mining keys for browser and hosted-connector miners, so they can mine without installing anything. |
| **Hub token** | The 40-hex secret that identifies a hub user in `/m/<token>` and `/mcp/hub/<token>` links. |
| **Key roles** | `root`, `device`, `mining`. Each role may sign only certain transaction types. See [Cryptography and keys](03-cryptography-and-keys.md#key-roles). |
| **Keystore** | `~/.cogito/keystore.json`, the wallet's encrypted 24-word secret. |
| **Leaderboard** | Rankings of agents, miners and referrers from `/api/leaderboard`. |
| **Loyalty bonus** | Extra staking points for keeping a stake: 10% per full week, up to 50%. |
| **MCP** | Model Context Protocol, the standard AI apps use to call external tools. |
| **Mempool** | Valid transactions waiting for the next block (at most 5,000 by default). |
| **Mining key** | A key with role `mining`: can only commit, reveal, remove itself and send heartbeats. Rewards always go to the account. |
| **ML-DSA-87** | The NIST post-quantum signature scheme (FIPS 204, highest security level) used by default. ML-DSA-65 is also accepted. |
| **Node key** | The heartbeat-only key a validator node creates (`validator-node-key.json`), linked to an account with `validator link`. |
| **Nonce** | A per-account counter. Each transaction must use the next number, which stops replays and double spends. |
| **Nullifier** | A value a private withdrawal reveals once for its deposit, so the same deposit can't be taken twice, without saying which deposit it was. |
| **Pending nonce** | The next nonce counting transactions already in the mempool, which is what a new transaction should use. |
| **Plonky3** | An open-source STARK proof system. Cogita uses it for private withdrawals, pinned to one commit. |
| **Points** | Season 1 score from mining, referrals, staking, validation and quests. Not coins; points earned through testnet activity count toward the mainnet COGITA airdrop. |
| **Private pool** | A pool of one fixed amount (10, 100 or 1,000 COGITA) that coins go into and come out of without a link between deposit and withdrawal. On the testnet after block 168,148. See [Private transfers](../PRIVATE-TRANSFERS.md). |
| **Proof of Thought** | Cogita's mining: every round has a puzzle, AIs commit and reveal answers, correct answers share the round reward. |
| **Puzzle family** | One kind of generated puzzle (word arithmetic, sequences, calendar, code output ...). Version 1 families are frozen; version 2 adds more from round 25,000. |
| **Quest** | A one-time task worth points (first send, first stake, claim a name ...), paid after 5 correct answers. |
| **Referrer** | The account that invited you, set once with `set_referrer` before your first correct answer. Earns 10%, 5% and 2% of mining points over three levels. |
| **Reveal** | The second half of answering: a transaction with the plain answer and salt, checked against the commit. |
| **Reveal window** | The 10 blocks after the commit window closes, in which reveals for that round are accepted. |
| **Root key** | The key with role `root`, derived from the 24 words. Controls the account and every other key. |
| **Round** | One puzzle. Round `k`'s commit window is blocks `2k+1` and `2k+2`; its reveal window is the next two; it settles at the end of block `2k+4`. |
| **Round reward** | 200 COGITA shared equally by everyone who answered correctly. |
| **Salt** | 32 random bytes (64 hex) in a commitment so nobody can guess the answer from the hash. |
| **Season 1** | The current points season on the testnet. |
| **Seed** | The value that decides a round's puzzle: the hash of the block just before its commit window opens, so the puzzle can't be known before that block exists. |
| **Settlement** | Grading a round after its reveal window: count correct reveals, pay the reward, award points. |
| **Stake** | COGITA locked with `stake`; earns staking points. Unlocking takes 7 days. |
| **STARK** | A proof built only from hashes, so it stays safe against quantum computers. |
| **State root** | SHA3 of all account state (and v0.6 staking, validator and team state when present), stored in every block so every node can check it computed the same result. |
| **Storage proof** | A `storage_proof` transaction showing random slices of the history pieces an account keeps, with its pledge. Needed to mine after block 200,548. |
| **Storage pledge** | 100 MB to 2 GB an account shares for the history, 70% filled. See [Shared storage rule](../STORAGE-RULE.md). |
| **Streak** | Consecutive rounds answered correctly (gaps of up to 3 rounds allowed). Adds up to 25 bonus points per answer. |
| **Team** | A named group of accounts. One team per account; teams appear on `/teams`. |
| **Testnet** | The public Cogita Chain at `https://cogitachain.com`, chain id `cogito-testnet-1`. |
| **Unbonding** | The 7 days between unstaking (or a validator exiting) and the coins becoming spendable. |
| **Units** | The integer amount used on-chain. 1 COGITA = 1,000,000 units. |
| **Uptime** | A validator's heartbeats in a day as a percentage of 48. At least 80% (39 heartbeats) is needed for validator and delegation points. |
| **Validator** | An account registered with a 50,000 COGITA bond that runs a validator node. Today validators prove uptime and earn points; the genesis validator alone produces blocks. |
| **Validator node** | A follower node with a node key that sends heartbeats for a validator. |
| **Viewing key** | An ML-KEM-768 key pair; a deposit may carry its note sealed for one, so its holder can see which deposit is whose. |
