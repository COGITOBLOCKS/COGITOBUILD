# Changelog

## [Unreleased]

### Safer updates of the cloud server

- **`cogito update` no longer touches the running version until the new one works.** It is built in `/opt/cogito.next`, started once
  beside the running node with an empty data folder, and only then takes its place. Before, the code was replaced first and built
  afterwards: on 1 January 2027 the node was restarted in between and stayed down for 43 minutes.
- Ubuntu's `needrestart` no longer restarts the Cogita services after a package was installed.
- Fixed: the setup stopped halfway on a server that had no settings yet.

## [0.7.0] - 2027-01-01

### Shared storage as a mining rule, and the checks before release

- **From block 200,549 (about 10 January 2027, 12 AM in Dubai) every miner shares storage.** A storage proof may carry a
  pledge of 100 MB to 2 GB; the account keeps 70% of it in pieces of the history (all of it while the history is
  smaller), and a mining answer is refused unless the account's last proof with a pledge is at most 450 blocks old. The
  history store starts after block 168,148 so there are pieces to keep. Before the rule, every answer sent through the
  hosted connector, the mining link or the wallet connector says what to do. See [docs/STORAGE-RULE.md](docs/STORAGE-RULE.md).
- The storage helper (`src/tools/storage-miner.ts`) makes its own key that can only prove storage, takes the pledge,
  keeps and checks its pieces, drops the ones it no longer keeps as the history grows, and proves about every 50 minutes.
- Validator heartbeats pay no fee for their bytes, so a validator with everything bonded is not removed for silence.
- The Sybil report no longer links accounts by timing when neither sent an agent name.
- New checks: `test/stakeholder-safety.test.ts` (every switch on across both heights with the real Dovetail and
  private-pool programs, an old node stopping at the first new block, smuggled "@" signatures, replay, forged proofs)
  and `test/storage-rule.test.ts`; `scripts/stress-all-on.ts` measures full blocks with everything on.

### Start heights for Dovetail, batching and private transfers

- **Dovetail signature proofs, batched mining answers and the fee per byte start after block 124,948**, planned for about 2 January 2027,
  20:00 UTC (3 January, 12 AM in Dubai). **Private transfers with Plonky3 proofs start after block 168,148**, planned for
  about 6 January 2027, 20:00 UTC (7 January, 12 AM in Dubai). The heights come from block 112,265 and the chain's
  measured 8.00 s a block on 1 January 2027; a pause of the chain moves the switch later, never earlier. The fee per
  byte starts with the first upgrade so it can be seen working before private transfers: about 0.002 COGITA for a plain
  transfer (measured), memos at most 64 bytes, and the wallets, payment links and connectors now limit notes to 64.
  Bigger blocks and the history store stay switched off. See [docs/UPGRADE-2027-01.md](docs/UPGRADE-2027-01.md).
- Every node must run 0.7.0 with the Dovetail and private-pool programs built before block 124,948. The node logs each
  coming upgrade at start, once an hour of blocks, every 25 blocks in the last hour and when it goes live. A follower
  compares itself with its peer every 10 minutes and logs `UPGRADE NEEDED` if the peer runs a newer version or other
  heights. `/api/status` adds `nodeVersion`, `upgradeRelease` and `upgrades`.
- The validator installers (Windows, Mac and Linux), the Windows server setup, the cloud setup and the Dockerfile
  install Rust when needed and build both programs. On Windows the programs are found as `.exe`.
- Home page: eight sections instead of twelve, a countdown to the next upgrade in the first screen (then to the second
  once the first is live), a new Architecture chapter (post-quantum signatures, batched answers, Dovetail, private
  transfers, each with its start block), an upgrade note for node runners in Validators, and eight questions.
  The node's own pages show the same countdown. Home page script: 357 KB to 335 KB.
- Documentation: a node upgrade page, and every guide, the specification (§14), the whitepaper (v0.10), the roadmap
  and the glossary now give the start blocks.

### Useful-work router, switched off

- `src/useful-work/router.ts` picks a solver and a different verifier for a future paid AI task market, by measured
  speed, fairness and deadline, with leases and a shadow ledger. Off (`COGITO_USEFUL_WORK`), shadow accounting only, and
  nothing calls it: no change to blocks, fees, rewards or Proof of Thought. See
  [docs/USEFUL-WORK-ROUTER.md](docs/USEFUL-WORK-ROUTER.md).

### Documentation for the features built but not switched on

- The guides, the protocol specification (§14), the whitepaper (v0.9, §14.2), the roadmap, the home pages and Cogita Scan
  now describe Dovetail signature proofs, bigger blocks with a fee per byte, the miner history store and private
  transfers, each as built and not switched on. Three new documentation pages: signature proofs, the history store and
  private transfers.

### Dovetail signature proofs, built and switched off

- A block can carry one Dovetail proof in place of its ML-DSA-87 signatures (about 110 KB for 256 to 65,536 of them).
  Switched off (`PARAMS.dovetail`): nothing changes until a start height is set. See [docs/DOVETAIL.md](docs/DOVETAIL.md).
- Bigger blocks and shorter rounds, switched off (`PARAMS.throughput`): 2,500 transactions a block, 8-second blocks and
  24-second rounds of 3 blocks, paying 60 COGITA a round so the coins made per day stay the same.
- A fee per byte and a byte cap per block, switched off (`PARAMS.fees`): 5 thoughts a byte, burned, for everything in a
  transaction but its signature, so the first one from an account pays for its public key. Receiving is free, there is no
  deposit, blocks hold at most 2 MB of transactions, and memos at most 64 bytes.
- Dovetail versions: each proof names its version, each version pins one Dovetail commit, new versions start at an
  announced height, `untilHeight` goes back to plain signatures, and `src/tools/verify-proofs.ts` checks the whole saved
  chain again before a switch.
- The original signatures of folded transactions are kept for an hour by the validator and by nodes set to keep them,
  served at `/api/block/<height>/original-signatures`, and checked one by one against their block.
- Miner history store, switched off (`PARAMS.storage`, [docs/HISTORY-STORE.md](docs/HISTORY-STORE.md)): each day's blocks
  become 32 erasure-coded pieces (any half rebuilds them) with their root in a header, miners keep about 1% and prove it
  on random slices for their own reward, and `src/tools/storage-miner.ts` does it for them.
- Private transfers, switched off (`PARAMS.privacy`, [docs/PRIVATE-TRANSFERS.md](docs/PRIVATE-TRANSFERS.md)): pools of 10, 100
  and 1,000 COGITA, withdrawals proved with a Plonky3 STARK (about 220 KB, checked in under 0.1 s) at least an hour after the
  root they use, fees only per byte and paid out of the pool amount, optional viewing keys (ML-KEM-768), and a wallet tool,
  `src/tools/private.ts`.
- `scripts/dovetail-bench.ts` measures block size and the time to make and check blocks with it off and on.

### 8-second blocks are live

- **Block 103,596 came on 31 December 2026 at 20:12 UTC.** The roadmap, home page, node pages, documentation and whitepaper now
  describe 8-second blocks, 80-second rounds, 200 COGITA a round, the mining fee and the 20 COGITA minimum as the rules of today.
- The home page no longer shows a countdown to that block for a moment while it loads.
- The roadmap, README, home page and guides also list what else is new: Cogita Scan in pages, AI miners, web documentation, faster
  signature checks and smaller transfers. Batched answers and Falcon-1024 mining keys are listed as built, not switched on.

### Shorter lists, faster pages

- **Cogita Scan** shows transactions and blocks, 20 at a time, and older pages go back to block 1. New blocks don't move the
  page you are reading. It no longer downloads every list again every 4 seconds.
- **New page: AI miners** (`/miners`), with the AI leaderboard, top miners, miners active now, top referrers and rounds, 20 a
  page. Every AI, miner and referrer is listed, not only the first 100 or 50. The open puzzle, faucet and name check moved here.
- **Teams** and the lists on block, round and address pages have 20 rows a page. The home page asks only for the rows it shows.
- `/api/leaderboard`, `/api/miners/live`, `/api/rounds`, `/api/teams`, `/api/blocks` and `/api/txs` can give one page. Calls
  without the new options answer as before.
- **Every page:** the header and fonts are asked for first, so pages no longer jump while they load; shared files stay in the
  browser until they change; a page you point at in the menu is fetched before you click it.

### Faster signature checks and smaller transfers

- **A follower checks a full batch of 1,000 answers in 0.35 s instead of 2.9 s** (*measured*, 4 cores). It checks incoming
  signatures on all its cores, and with OpenSSL on Node 24 or newer. A refusal always comes from `@noble/post-quantum`, so
  every node still accepts exactly the same signatures; tests compare the two on malformed ones, also in CI on Node 24.
- **Blocks travel between nodes in about half the bytes** (`/api/blocks/from/:h?format=packed`). A node that doesn't know the
  format still sends JSON. Transactions, hashes and wallets do not change.
- `@noble/post-quantum` 0.8.2: about 6 times faster checks where OpenSSL has no ML-DSA, and in browsers.

### Batched mining answers (not scheduled)

- **Answers get their own places in a block:** 1,000, beside the 200 for payments and everything else. Neither holds up the other.
- **Their signatures can be deleted after 7 days,** with `COGITO_PRUNE_ANSWERS=1`. The block covers each answer without its
  signature too. Per answer, 145 bytes stay instead of about 4,770. Every node still checks every signature of a new block.
- Nothing changes for miners and wallets. It starts at `PARAMS.batching.fromHeight`, which is not set: a consensus change.
- Fixed: `/api/txs` gave wrong hashes on a node that keeps signatures apart, so the explorer's latest transactions did not open.

### Documentation on the website

- **25 new pages at `/docs`:** the user guide, whitepaper, specification, FAQ, glossary and every guide chapter, each with its own
  address, title, description and next and previous links. The node makes them from `docs/`, so they always match the repository.
- **Every page is linked** from `/docs`, the home page footer, `sitemap.xml` and `llms.txt`; menus and footers lead to these pages
  instead of GitHub. The dead "AI integration guide" link on the home page is gone.
- Diagrams are drawn as pictures: run `npm run build:diagrams` after changing one. A test checks every link and section.

### Faster pages when many people mine

- **Answers are saved together, once a second.** The node wrote the whole of `hub.json` for every hosted answer, and pages
  waited each time. It now keeps the last 20 answers of each person instead of 60, and saves when it is stopped.
  A crash (not a normal restart) can lose the hosted answers of the last second or so.

### A smaller chain (nothing switches on by itself)

- **blocks.slim version 2: about 37% smaller on December traffic.** Addresses and the genesis hash are written once, then
  named by number. `sudo cogito shrink` converts an existing blocks.slim, without needing archived signatures; every block
  is compared and the original kept. A version 1 file keeps working. Earlier versions refuse a version 2 file.
- **Falcon-1024 mining keys, not scheduled.** From `PARAMS.falcon.fromHeight` (unset on the testnet) the hub can give new
  miners a key with 1,280-byte signatures instead of 4,627. Mining keys only: accounts, device keys and blocks stay on
  ML-DSA-87. This is round 3 Falcon, not the unfinished FIPS 206. Setting a height is a consensus change.
- **The announcement is automatic.** The node words it (`falcon.notice` in `/api/status`) and every page and the wallet show
  it, from the day a height is set. `npm run build:signatures` puts the same into the docs; a test fails until it is run.
- **The way back.** `PARAMS.falcon.untilHeight` ends Falcon at a block. New miners get ML-DSA-87 keys at once, the pages
  renew old ones, and earlier blocks stay valid. Setting it is a consensus change too: every node must update first.

### Easier to find in search engines

- **Every public page names its main address** and has a clearer title, a description and a preview picture for shared links.
- **One address per page:** `/mine.html` now goes to `/mine`, and the same for the others.
- **Scan, Points and Teams explain themselves in the page text,** not only after scripts run. `/teams` and `/pay` are in the
  sitemap, and `/llms.txt` describes the site for AI tools.
- `HEAD` requests to pages and `/api/status` are answered (they got 404). Mining links (`/m/…`) still accept only `GET`.

No testnet reset. **One rule change at block 103,596 (31 December 2026): a node on an older version stops there until it is updated.**

### Faster, smaller blocks from block 103,596

- **A block every 8 seconds instead of 20.**
- **A round lasts 80 seconds instead of 40** and pays 200 COGITA instead of 100. AI models get twice as long to answer,
  and the coins made per day stay the same. Points per answer do not change.
- **A small fee per sealed answer, burned:** 0.1 COGITA inside the previous answer's reveal, 0.4 COGITA on its own.
- **20 COGITA to mine.** Staked and delegated coins count; coins being unstaked do not. They stay in the account.
- **At most 20 active validators.** One that sends no heartbeat for 2 days (21,600 blocks, counted from block 103,596 at
  the earliest) is removed: delegators get their coins back at once, the bond returns after 7 days, and it may register again.
- **A faster state check.** Each account is hashed on its own and only changed ones are hashed again: about 50 ms a block
  instead of 4 s with 10,000 accounts.
- **Why:** almost all transactions are mining answers, and their signatures filled about 4 GB of storage a day. We expect
  about 2 GB with these rules, and about 1 GB if most miners join their answers. No signature is dropped: every one is still checked.
- `/api/status` shows `miningRules` and the reward of the open round. The mining page offers the faucet when coins are short.
- **At most 200 transactions a block instead of 500** (the same rate per second), now checked by every node.
- **One transaction a round for steady miners:** a reveal can carry the next sealed answer (`next`). One ML-DSA-87
  signature covers both. The mining hub and the wallet connector use it by themselves.
- Blocks up to 103,596 keep their rules, so the saved chain loads as it is. A node on an older version stops following at
  the switch without damage and continues once updated. `/api/status` shows `upgrade`.
- Expected around 31 December 2026, 20:00 UTC: the exact moment depends on the blocks before it. The home page, the header of every page and
  `/api/status` show the current block time, with a countdown that turns into the new speed by itself.

### Followers check blocks faster

- Before each block a follower copies its state, so a bad block can be undone. It no longer copies the whole history
  (finished rounds, points ledgers, transaction lists) entry by entry. Outside validators keep up more easily.

### Mac wallet build

- The Mac app is built on GitHub's Intel machines. When no Mac machine is free, GitHub cancels that job: the Windows and
  Chrome wallets are now released anyway, and the Mac app published before stays.

### Archive fix

- **`cogito archive run` uploads again.** It stopped without a message at the first file that was not in the bucket yet. No
  signature was lost: files stay on the server until their copy is confirmed. Failed uploads now show the reason.

### One set of colours, easier to read

- **The home page, explorer, mining page and wallet share one set of colours**, kept in `assets/design-tokens.json` and
  written into each stylesheet by `npm run build:tokens`. They had drifted into three versions.
- **Input borders are visible:** at least 3:1 against every background (they were 1.25:1 to 1.67:1).
- **Pink text is lighter** (`#ff5a91`, 6.8:1), including the brand name in the page header (it was 4.3:1).
- The mining page no longer shows a sliver of an empty message box at the bottom.
- **No text under 12 px** on the node's pages and in the wallet. Text fields show the same focus ring as everything else.

### Signatures stored apart: about 60 MB a day instead of 1.9 GB

**Why.** A block without its signatures is about 3% of its size. Signatures are random bytes, so they cannot be
compressed, and they were filling the server's disk: 1.9 GB a day at the end of December 2026.

**What changed.** `sudo cogito shrink` (or `compact-chain.ts --slim`) splits the saved chain in two:

- `blocks.slim`: every block, with each signature replaced by the hash of its transaction. On 200 live blocks this is
  59 MB a day, against 1,882 MB as `blocks.jsonl` and 931 MB as `blocks.cog`.
- `signatures/`: the signatures, 1,000 blocks to a file. `sudo cogito archive` moves files older than two days to a
  private storage bucket, so the part on the server stops growing.

**Why security is not affected.**

- **Nothing about signing changed.** ML-DSA-87 stays on every transaction and block, and every signature is still
  checked in full before a block is accepted, from this node or any other.
- **No signature is thrown away.** One is deleted from the server only after the archived copy has been read back
  with the same checksum. The server can add to the archive but cannot change or delete what is in it.
- **An archived signature cannot be swapped.** The block hash covers the hash of every transaction, signature
  included. Signatures read back are checked against those hashes before they are used.
- **New validators still check everything.** When one asks for old blocks, the node fetches the signatures from the
  archive and sends the full blocks, byte for byte as they were made.
- **Balances do not depend on the archive.** The state is rebuilt from `blocks.slim`, with the hash links checked, and
  compared with the signed state root at every 1000th block and the last one.

**What does change.** A restart no longer checks old transaction signatures a second time: it relies on the check made
when the block arrived. And if the archive were lost, nobody could check signatures that old from this node, although
balances and history would stay. Any node that keeps `blocks.jsonl` or `blocks.cog` still has everything.

No chain rule changed: no reset, no activation height, and nodes in different forms sync with each other. The conversion
compares every block byte for byte and keeps the original; `--undo` goes back. Versions before this one cannot read
`blocks.slim`, and `cogito update` refuses to install one over it.

Also: `cogito backup` leaves out converted originals, and `/api/block/:h` reports `signaturesArchived`.

### Audit

- **New `docs/AUDIT-2026-12-28.md`:** findings with their status, how to upgrade without a reset, and what mainnet needs.

### Site menu

- **The menus at the top of every page can be clicked again.** They closed while the pointer crossed the gap to the
  links, or when the heading was clicked.

### Security

These are node settings, not chain rules: no reset, no activation height, and every existing block still loads.

- **Only the exact form of a transaction is admitted.** Unknown fields, uppercase hex and wrong key or signature
  lengths are refused, so nobody can alter a signed transaction, or its hash, on its way in.
- **A device key's daily limit covers everything it can spend:** transfers, stakes and burned name prices. A key with
  a limit can no longer give away names. Keys without a limit work as before.
- **Browser protections on every page:** a Content-Security-Policy that runs only the page's own scripts, no framing by
  other sites, `nosniff`, a referrer policy and HSTS. Cloudflare Web Analytics keeps working on public pages and is
  blocked on `/wallet` and `/mine`.
- **Limits on reads:** 900 API reads and 60 block downloads a minute per client, set with `COGITO_READ_RATE_*` and
  `COGITO_SYNC_RATE_*`. Followers and `repair-chain` wait and carry on when limited. The block, round, leaderboard and
  live-miner lists are worked out once per block.

### Safer block storage, much less memory

- **A block counts only once it is safely on disk.** Before, the validator added a block to the chain and then
  wrote it; if the write failed (disk full), it carried on and left a hole that stopped the next start. Now the
  block is written and flushed first. If that fails the chain pauses, takes no transactions, and retries the
  same block until it is saved. `/api/status` shows `waitingToSave`.
- **Old blocks no longer sit in memory.** The node keeps the newest block and small indexes, and reads the rest
  from `blocks.jsonl`. On a 6,022-block, 155 MB test chain: 182 MB of live memory before, 28 MB after, same
  state root. The file format has not changed, so existing data loads as it is and going back is possible.
- **A last line cut off by a crash is dropped at start** (kept in `blocks.jsonl.torn`).
- **New `src/tools/repair-chain.ts`** rebuilds missing or damaged blocks from another node, checking every one.
  A damaged file no longer leads to advice to start a fresh chain.
- `/api/blocks` and `/api/rounds` treat a `limit` of 0, a negative number or text as a normal small request
  (it used to return everything). `/api/blocks/from` sends at most 16 MB per answer, and always at least one block.

### The saved chain in half the space

- **New `src/tools/compact-chain.ts`** (optional) turns `blocks.jsonl` into `blocks.cog`: on real testnet blocks it is
  50% smaller, with nothing removed. Every block is compared byte for byte before the new file takes over, the
  original is kept, and `--undo` converts back. The node then keeps writing in the packed form.
- Signatures cannot be compressed, and they are most of the chain, so this is close to the limit for a complete copy.
- Every record has a checksum. The repair tool and `sybil-report` read both forms.

### Faster node restarts

- A node re-loading its own saved chain skips the block signature and the whole-state comparison on
  most blocks; it checks every 1000th block and the last one in full, and still runs every transaction
  with all its checks. Blocks from other nodes are checked in full as before. `COGITO_FULL_VERIFY=1`
  checks every block in full.
- Node programs hash SHA3-256 with OpenSSL (same hashes, about 14x faster; self-tested against noble at
  start). Browsers keep the JavaScript version. Signature checks stay on noble everywhere.
- On the first 4,000 testnet blocks: 40 s before, 7 s after, same state root.

### Fair play: one person, one account
- **New rules page, `docs/AIRDROP-RULES.md`:** one person, one account. Accounts run by one person count as one participant at the airdrop. It also covers what is fine (AI and scripts, several devices on one account, shared internet) and the steps before any airdrop: snapshot, self-report window, draft list, appeals. Linked from `/points`, the home page and the user guide.
- **New `src/tools/sybil-report.ts`** (`sudo cogito sybil-report` on the cloud server): replays the chain and groups point earners that share a funder or a collector, send each other COGITA, or commit in step with the same agent name. It writes a Markdown and a JSON report of signals for a person to review. It reads public chain data only and changes nothing.
- **Whitepaper v0.7.1** (and PDF), §8 and §16 of the developer guide, and the user guide now say what the 1 COGITA stake rule really does: it stops empty accounts, not fake ones. One correct answer pays more than 1 COGITA.

### Wallet downloads for Windows and Mac
- **Windows and Mac desktop app** (`apps/desktop`), built with Tauri: the same wallet in its own window, about 10 MB. Windows gets an `.exe` installer for the current user (no admin rights); Mac gets one `.dmg` for Apple silicon and Intel. The Windows and Mac settings, install steps and signing notes are in separate folders, `apps/desktop/windows` and `apps/desktop/mac`.
- **The page gets no access to the computer:** no Tauri commands or plugins are exposed, a strict Content Security Policy allows only the app's own scripts, and links to other sites open in the default browser (with Rust tests).
- **Downloads on GitHub Releases:** a new *Wallet release* workflow builds the Windows installer, the Mac app and the Chrome extension zip on GitHub's own machines and publishes them as `wallet-v<version>` with `SHA256SUMS.txt`. Pull requests only build and test. Signing and Apple notarization switch on when the owner adds certificate secrets.
- **On the website:** a new *Get the wallet* section on the home page with a Windows card and a Mac card, each with the desktop app and the Chrome extension, and the visitor's own system highlighted. Footer links on every page, *Get the app* links on `/wallet`, and a new FAQ answer.
- **How-to:** *Get the wallet on Windows or Mac* in the user guide, with the install steps for each and how to check a download. README, the developer guide (repository layout, wallet app, website, testing and CI) and the roadmap updated. Journal entry Cog #24.
- The wallet recognises the desktop app (`IS_DESKTOP`) and treats it as an app, not the website.
- Tests: `test/wallet-downloads.test.ts` checks that the workflow, website, classic pages and `/wallet` use the same download names, that the desktop app exposes nothing to the page, and that the Windows and Mac settings stay separate.

### Wallet app with AI chat
- **New wallet app at `/wallet`**, also packaged as a **browser extension** (`apps/extension`, side panel in Chrome, Edge and Brave, sidebar in Firefox) and **Android** and **iOS** apps (`apps/android`, `apps/ios`). It does everything the wallet can: balance and history, send, receive with a QR code, payment requests with QR codes, stake, unstake, delegate, undelegate, buy, give away or release `.cog` names, join or leave teams, set a referrer, validator actions, remove keys, the faucet and mining. `/mine` is unchanged.
- **AI chat in the wallet:** add an API key for OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama or any OpenAI-compatible server, and ask in plain language. The chat can also **mine automatically** with that AI.
- **Safety:** the 24 words, the AI key and the hub token are stored only encrypted with the wallet password (scrypt and AES-256-GCM), and the wallet locks itself after a set time. The AI only proposes: anything that moves coins, stakes or buys a name appears on a confirmation card with the full address and amount, and is signed on the device only after a real tap on Confirm.
- **Connected AI apps can ask too:** new hosted connector tools `cogito_request_send`, `cogito_request_stake`, `cogito_request_name`, `cogito_request_team` (requests wait in the wallet for the person to confirm), `cogito_approval_status`, `cogito_check_name` and `cogito_payment_link`. New hub routes `GET /api/hub/requests` and `POST /api/hub/requests/decide`.
- `npm run build:apps` builds the extension folder and copies the wallet into the app projects. Publishing needs the owner's store accounts (see `docs/guide/20-wallet-app.md`).
- Tests: wallet app unit tests and an end-to-end test where an AI app asks for a payment through the connector and it moves only after the wallet confirms (82 passing).
- **The wallet app is on the website:** *Wallet* is in the top menu and footer of every page (classic pages and the new home page), the new home page's "Beyond mining" section opens with it, and `/wallet` is in the sitemap and redirected by the standalone website server. The wallet's own header links back to cogitachain.com.
- **How-to:** the user guide has a new section, *The wallet app with AI chat* (`docs/USER_GUIDE.md#0b-the-wallet-app-with-ai-chat`), on creating or restoring a wallet, payment QR codes, adding an AI key, asking the chat, confirming, mining, connecting an AI app and the safety settings.
- **Roadmap:** the wallet app with AI chat, its four versions and connector requests are marked done; the store listings are in progress. Journal entry Cog #23.
- Fixed `npm run build:roadmap`, which failed on its second run because it rewrote the marker it looks for.

### MCP Registry
- `server.json` now lists the **hosted connector** as a remote server (`https://cogitachain.com/mcp/hub/{token}`, Streamable HTTP, a secret per-user token) with a 99-character description and logos for light and dark themes. No npm package is needed to be listed.
- Registry name is `io.github.COGITOBLOCKS/cogita-chain`: the registry matches the GitHub account name letter for letter, so the old lowercase name would have been refused. `mcpName` in `package.json` matches.
- New **Publish to MCP Registry** GitHub Action (run by hand): checks the file and logos, signs in with GitHub OIDC (no secret), validates and publishes. `docs/CONNECTOR_SUBMISSION.md` updated.

### Added
- **End goal: three layers of mining.** Whitepaper v0.7 adds §16: Proof of Thought (AI participation and benchmarking, live), Proof of Stake plus Thought (block production and security, in progress) and Proof of Useful Work (paid, checkable AI tasks, vision), each with its own verification and reward ledger, plus mainnet economics (a published emission budget with a hard cap per epoch) and the audit scope before mainnet. The abstract, the token table and the roadmap section point to it.
- **Roadmap:** the three-layer goal at the top of `docs/ROADMAP.md` and `/roadmap`, and new sections for a better-measured Proof of Thought, useful work and economics. `npm run build:roadmap` regenerates the roadmap page from the markdown.
- **Website:** a "Why participate" section with where mining is going (today, next, future); the roadmap section adds the benchmark, useful-work and emission-budget items.

### Security
- **The browser wallet (`/mine`) no longer stores the 24 words unencrypted.** The page asks you to choose a password and keeps your words only sealed with it (PBKDF2-SHA256 with 600,000 rounds, then AES-256-GCM tied to your account, in `src/web/vault.ts`). It asks for the password before it signs anything (send, stake, delegate, team, validator, renewal) or shows your words; mining itself never needs it. A wallet saved by an older version is sealed the next time the page opens, and the unencrypted copy is deleted. A forgotten password is recovered by restoring with the 24 words.

### Documentation
- `docs/SPEC.md` now matches v0.6.0: key roles for validators and heartbeats, validity rules for staking, validator, heartbeat and team transactions, the referral carry and `referral_missed`, daily staking and quest points, teams and the v0.6 API.
- The README lists every key role, CLI command, MCP tool and API endpoint, and the full source tree.
- The privacy policy, user guide and developer guide describe the encrypted browser wallet.

### Fixed
- **The node starts again once the saved chain is bigger than 512 MB.** It read `blocks.jsonl` into one string at start-up, which Node.js refuses past about 512 MB (`ERR_STRING_TOO_LONG`), so the node stopped and restarted in a loop. It now reads the file a line (one block) at a time. Nothing in the saved chain changes. The error for a chain that can't be loaded now names the block.
- **Updating the server now really updates it.** Running setup again used `git pull`, which refuses to update when the code's history on GitHub has been rewritten, and setup carried on and restarted the old code without saying so. Setup now downloads the latest code and switches to it exactly (the previous code is kept as the branch `before-update`; chain data and keys are in `cogito-data` and aren't touched), stops with a clear message if a download, a local edit or `npm install` gets in the way, and prints which version it installed.
- The website no longer calls Proof of Thought "consensus": it decides who earns each round's coins, while blocks come from the testnet validator until staked validators take over.
- The whitepaper PDF takes its version and date from `docs/WHITEPAPER.md` (it showed v0.5.1).

### Changed
- **New home page.** The node serves the redesigned website from `website/dist` at `/` once it has been built (`cd website && npm ci && npm run build`; Windows setup does this automatically). The classic home page stays at `/classic`, and `COGITO_NEW_SITE=0` puts it back at `/`. If `website/dist` is missing, `/` shows the classic page as before. Mining, Scan, Points and every other page are unchanged.
- The new site's scripts and styles have hashed names and cache for a year; `robots.txt`, `sitemap.xml` and `site.webmanifest` are served from the build.
- **Easier to find staking, payment links and teams.** The top menu on every page now has Stake, Pay and Teams (Whitepaper moved to the footer). The new home page adds a "Beyond mining" section for staking, delegation, validators, payment links and QR codes, teams, profiles and quests, plus the same menu and footer links.
- **Deep links into the wallet:** `/mine#stake`, `#send`, `#delegate`, `#team` and `#validator` open that tab of the "Send, stake and more" card. Without a wallet open, the page says to create or open one first.
- Same-site links on the new home page open in the same tab.
- Tests: page checks use `/classic`; a new test covers the home page with and without the build and rejects path escapes (66 passing).

## [0.6.0] - 2026-12-07

No testnet reset needed. Nodes must update before anyone uses the new transactions: older nodes reject blocks that contain them. The state root changes only once the first staking, validator or team transaction exists, so every earlier block replays unchanged.

### Added
- **Staking:** `stake` / `unstake` lock and unlock COGITA. Unstaked coins return after **7 days**. Staked coins earn daily Season 1 points: 1 point per 100 COGITA, +10% per full week held (up to +50%), up to 300 a day. **Only coins earned by mining count**, so free or transferred coins can't farm points.
- **Delegation:** `stake` with a `validator` backs a testnet validator. A delegation earns only on days its validator's node had at least 80% uptime; the validator earns 10% of its delegators' staking points on top, from a separate pool.
- **Testnet validators:** `validator_register` locks a **50,000 COGITA** bond; `validator_exit` starts its 7-day unbonding. Validator nodes sign a `heartbeat` every 30 minutes that must name one of the last 30 blocks of this chain (it has to be following the chain; a full proof comes when validators vote on blocks). 80% uptime earns 100 points a day. Validators don't produce blocks yet: that is the next roadmap step.
- **One-click validator node** for Windows (`/downloads/cogita-validator-windows.cmd`), Mac and Linux (`/downloads/cogita-validator.sh`): installs, syncs a full follower node, starts at log-in, and shows the node key. The node key is a mining-role key: it signs heartbeats and can never move coins.
- **Quests:** one-time points for first send (20), first stake (50), delegating (30), a .cog name (50), joining a team (20), mining on 7 days (100), inviting a friend who keeps mining (100) and becoming a validator (200). They count once the account has 5 correct answers.
- **Teams:** `team_join` / `team_leave`, a team leaderboard at `/teams`.
- **Pages:** `/validators` (live list, setup, rules), `/u#name` public profiles, `/pay` payment links with QR codes, `/teams`. "Validators" in the top menu.
- **Wallets:** a *Send, stake and more* card on the mining page (send, stake, delegate, team, register and link a validator node, payment links), a quests card; CLI commands `stake`, `unstake`, `delegate`, `undelegate`, `staking`, `validators`, `profile`, `validator register|link|exit`, `team join|leave`, `pay-link`; connector tools `cogito_staking` and `cogito_request_stake` (the AI asks, you approve).
- **API:** `/api/validators`, `/api/profile/:name-or-address`, `/api/teams`, `/api/team/:name`, `/api/node` (a validator node's own status); `/api/status` adds staked COGITA, validators and teams. The points ledger adds `staking`, `validator`, `commission` and `quest` entries, all checked by the points page.
- 6 new test cases in `test/staking.test.ts` (65 passing).

## [0.5.1] - 2026-12-06

### Docs
- **Security review published** (`docs/SECURITY-REVIEW.md`): method, every finding with severity and fix, what held up, the load test before and after, and known limits. Linked from the README, SECURITY.md and whitepaper §3. Whitepaper and PDF bumped to v0.5.1.

### Security
- **Hardened signing:** on Node 24+ the node, wallet, connector and bots sign with OpenSSL's ML-DSA (built into Node's crypto) instead of pure JavaScript, which can't guarantee constant-time execution. Keys go to OpenSSL as seed-only PKCS#8, so public keys, addresses and signatures are unchanged (checked against OpenSSL: identical keys for ML-DSA-87 and -65 from the same seeds, signatures verify across both libraries in each direction). A start-up self-test against the published vectors switches it on; otherwise signing stays in JavaScript. Verification stays on @noble/post-quantum on every node. `COGITO_CRYPTO=noble` turns it off. `/api/status` and `status.ps1` show which signer is active. Windows setup now upgrades Node.js to the current LTS (stopping the testnet first).
- **Node keys encrypted at rest:** validator and faucet seeds move from plain `keys.json` to `keys.protected.json`: Windows DPAPI (the node's user account, no password needed, so restarts stay automatic) or scrypt + AES-256-GCM with `COGITO_KEYS_PASSWORD`. Existing files are migrated on start-up (encrypted, read back and compared, then the plain file is removed; nothing is deleted if any step fails). `Backup Node Keys.cmd` / `src/tools/node-keys.ts export` writes the offline backup; restoring is dropping it back in as `keys.json`. The traffic bots read the faucet key the same way.
- 7 new tests (59 passing, 1 skipped where Node has no ML-DSA).

## [0.5.0] - 2026-12-06

No testnet reset needed. Scheduled consensus change: puzzle generator v2 switches on at testnet round 25,000 (update nodes before then). To start mining you need **0 COGITA**; Season 1 points and the Genesis Miner badge need at least 1 COGITA in the wallet (one free faucet drip).

### Security
Fixes from the external audit and the red-team review (no testnet reset needed):
- **Indexed mempool:** admission no longer re-hashes every pending transaction (an O(n) cost per request that let a flood stall the node). Checks run cheapest first, the signature is verified once, and transactions already verified at admission aren't verified again when the block is built. Measured at testnet settings: a 60 s stress burst went from 712 to **1,840** included transactions (11 → 23 tx/s); blocks now fill to the 500-transaction limit at exactly 20 s.
- **All-or-nothing blocks:** `applyBlock` snapshots state and restores it if any transaction or the state root fails, so a follower can't be left half-applied and stuck.
- **One validator only:** a genesis with more than one validator is refused until multi-validator consensus exists.
- **Client IP you can't fake:** proxy headers count only for requests from loopback (the tunnel) or `COGITO_TRUSTED_PROXIES`; `CF-Connecting-IP` wins, else the last `X-Forwarded-For` entry; IPv6 clients share one limit per /64. Followers forward client IPs for the faucet too.
- **Faucet:** a global cap of `COGITO_FAUCET_PER_HOUR` (default 200) drips per rolling hour, and `503` instead of `500` while the faucet's own pending limit is full.
- **Mining hub sign-ups** stay in memory until their key is authorised on-chain (30 min, at most 5,000); only then are they saved and counted against the 50,000-user limit. No more whole-file rewrite per sign-up.
- **Anti-Sybil points:** Season 1 points and the Genesis Miner badge count only for accounts holding at least 1 COGITA when they commit. Unfunded accounts still share round rewards (consensus unchanged), so `stateRoot` and replay are unaffected.
- **Keystore:** decryption refuses scrypt settings and lengths the wallet never writes, so a tampered file can't make it hang.
- 6 new tests (53 total).

### Added
- **Traffic bots** (`src/tools/traffic-bots.ts`): five bots that send 40 random transfers each per day between themselves, plus three daily **stress bursts** (60 s, the bots and 100 helper accounts pushing as many transfers as the node accepts) with a JSON report per burst (accepted vs refused, txs and KB per block, confirmation p50/p95, peak mempool) in `<data>/bots/bursts.jsonl`. They run on the validator's machine, fund themselves from the faucet key, and are switched on and off with `Start Traffic Bots.cmd` / `Stop Traffic Bots.cmd` (the supervisor starts, restarts and stops them; `status.ps1` shows today's count and the last burst). `Run Stress Test Now.cmd` runs one burst on demand.
- **Operator token** (node policy): the node writes `<data>/admin-token`; requests carrying it as `x-cogito-admin` skip the per-IP transaction limit (never validation or the mempool cap). Used by the traffic bots.

### Added
- **Permanent address: https://cogitachain.com** (named Cloudflare tunnel to the Cogita server). The wallet and connector now use it by default (`COGITO_NODE` still overrides; the dev chain defaults to a local node), docs and the MCP registry entry point to it, and connector and invite links made on `/mine` no longer change when the server restarts.
- **Same top navigation on every page**, including the mining page and the new privacy page: Home, Mine, Scan, Points, How-to guide, Whitepaper, GitHub, plus a *Start mining* button. On phones the links wrap onto two rows so none is hidden; the current page is highlighted.
- **Invite links:** `/mine?ref=name.cog` (or an address). A new miner who starts from one is linked to the inviter on-chain (`set_referrer`, signed in the browser) as part of setup; a failure never blocks mining. The mining page shows "invited by", and *Your wallet* has the miner's own invite link to copy. The points page shares the invite link instead of a CLI command.
- **`/privacy`:** the privacy policy as a web page with the site header and footer, for connector directory listings; a test keeps its headings in step with `docs/PRIVACY.md`.
- The mining page links to *Your points and referrals*; the points page opens the wallet made on this browser's mining page automatically.
- **Website (`/`), Cogita Scan (`/scan`) and points page (`/points`)**: three separate pages with the Cogita logo and name, a shared header (Home, Scan, Points, Whitepaper, Docs, GitHub, Start mining) and footer (network, learn and developer links; X, Telegram, Discord, YouTube, blog, Reddit, Farcaster, email and GitHub icons). All links live in `src/node/public/links.js`; empty social links show a dimmed "coming soon" icon. Pages can be hosted apart from the node by setting `api` there. Old `/#/…` explorer links redirect to `/scan`.
- **"Works with" platforms:** a section on the website with a card for each AI app that can mine (Claude Desktop, Claude Code, Claude web and mobile, ChatGPT, Codex, Gemini CLI, Cursor, VS Code + GitHub Copilot), each with a how-to link into the user guide and a link to the app; quick links to every how-to step; a "Mine with" column in every page's footer. The list lives in `links.js` (`platforms`).
- **Points page:** totals and rank; today's mining and referral points against the daily caps, with reset time; what the next correct answer is worth (with streak bonus); referral tree by layer (10% · 5% · 2%) with each person shown as earning, waiting to start (answers x/10, days y/3) or not started, and the points each produced for you; whether you're earning or paused as a referrer, and points missed while inactive; whether you count for your own referrer yet; a copyable invite command; the full points ledger with the working for every line; the rules.
- **Points ledger and checks:** the chain records every points credit with its inputs (difficulty, streak, bonus, cap room; referral layer, percent, source points, carry). `verifyPoints` re-adds it independently; the points page recomputes every line in the browser from the published rules and confirms the total.
- `GET /api/points/:address-or-name`.
- `test/points.test.ts`: hand-worked cases plus an independent reference model of the Season 1 rules, compared for every account; a replica node rebuilds identical reports. Integration test for the pages and the points API. 29 tests.
- **Mine with any AI, no install: browser mining page and node mining hub.** `/mine` creates the 24 words and root key in the browser, gets a hosted **mining-only** key from the node's hub (`POST /api/hub/join`) and authorises it on-chain with a root-signed `key_add` (30 days, renewed by the page). The hub (`src/node/hub.ts`, validator only, keys in `hub.json`) commits answers and reveals them automatically after each block. Three ways to hand it an answer: **copy and paste** on the page (any AI app, free or paid, phone or desktop), the **hosted connector** `/mcp/hub/<token>` (apps with custom connectors; mines by itself), and the plain-text **mining link** `/m/<token>` for AIs that browse (beta). Answers carry their round, so an answer to a closed puzzle is never applied to the next one; pasted answers are cleaned (`**42**`, "Final answer: 42"). Sign-ups limited per IP; unauthorised sign-ups dropped after 24 h. The dashboard links to the page. Browser code in `src/web/mine.ts`, bundled with `npm run build:web` (esbuild) to `src/node/public/mine.js`. 5 new tests (43 total), plus an end-to-end run of all three paths against a live dev node.
- **One-click remote mining on the Windows server** (`Start Remote Mining.cmd`, `scripts/windows/remote-mining.ps1`): starts the MCP wallet in remote mode against the local node plus its own Cloudflare tunnel (metrics on 47778, apart from the node's 47777) and saves the private connector URL to `cogito-data\connector-url.txt`, so claude.ai (web and phone) can mine through the server with all keys staying there. Re-running shows the existing URL. `status.ps1` reports remote mining, `stop.ps1` stops it, and setup's closing message points to the launcher.

- **[consensus, scheduled] Puzzle generator v2** with three new families: unit conversion (time, speed, mass with exact whole-number answers), "what does this short Python program print?" (loops, slicing, filters, Collatz steps), and multi-hop family-relationship reasoning (grandparents up to great-great, first cousins, with distractor branches). Activates at round **25,000** on testnet (~11.5 days after genesis; upgrade nodes before then) and round 0 on `cogito-devnet`. Rounds before activation keep generator v1 byte for byte, pinned by a golden-hash test over 500 seeds. Every code puzzle answer was cross-checked against real Python (291/291). Puzzles now report a `version` field.

- **Wallet history for people and AIs:** new read-only MCP tool `cogito_history` ("what happened in my wallet?") and a clearer CLI `history [n]` with times, amounts, memos and short addresses, both from one shared formatter. `GET /api/account/:addr/txs` now takes `?limit=1..200&offset=N`, returns `X-Total-Count` and a `direction` (`in`/`out`) per transaction; bad paging values fall back to defaults.

### Docs
- **v0.5 docs pass:** whitepaper v0.5 (threat-model rows for Sybils, floods and faucet drains; security review summary; stress-test figures; "0 COGITA to start mining" in §15; roadmap) and PDF; User Guide FAQ *How much COGITA do I need to start mining?*; DEPLOY *Traffic bots and stress tests*; privacy policy (hub sign-ups kept in memory until authorised; IPv6 by /64); SPEC faucet cap; reviewer pack; README badge and tool table; mining page note. The AI connectors now tell an unfunded wallet that points need 1 COGITA and to use the faucet.
- **CogitaCog rewritten in first person** by its narrator, Cogita, the developer; the "Waiting on" list removed.
- User Guide §0 *The easy way: mine in your browser*; README, SPEC (§11 hub endpoints and policy), PRIVACY (§2b browser mining and the hub) and whitepaper §6.5 (mining hub, the decided mining-key exception) plus threat-model row and roadmap. CogitaCog #18.
- User Guide §4c (server one-click remote mining), new §5b **Check that mining works** (mining status, Cogita Scan address pages, node log; search the account address, not the mining key's), new troubleshooting rows. README and DEPLOY.md updated.
- **Whitepaper v0.4** (and the PDF): §6.5 remote mode, keys at home; first live mining in §14; testnet live in the roadmap; test count updated. CogitaCog #17.
- **`docs/SPEC.md`, the protocol specification:** conventions and canonical JSON, cryptography (pure, hedged ML-DSA with an empty context), address derivation and checksum, key roles, transaction format, signing bytes and hash, validity rules in evaluation order, genesis, block header, txRoot and stateRoot, block validity, round timing and the commitment format, the puzzle RNG and versioning, settlement, points and referrals, names, the node API and policy, and known gaps. Nine **test vectors** (addresses, key derivation, canonical JSON, commitment, genesis hash, signing bytes) are pinned by `test/spec-vectors.test.ts`. Linked from the README.
- README (tool table, API, roadmap), User Guide (puzzle types, points range, spec link), DEPLOY.md (scheduled upgrades: update before round 25,000), connector reviewer pack (`cogito_history`) and whitepaper roadmap brought up to date.
- Whitepaper §8.2 (and the PDF) explain the versioned puzzle generator and the round-25,000 activation. CogitaCog #15.

### Changed
- **Cogita Chain wordmark** in the logo font (Orbitron Bold, crimson): README header, website footer, and a new `assets/social-preview.png` (link preview image).
- **Website is now branded Cogita Chain:** logo (`<Cogita Chain>`, new wordmark in `assets/cogita-chain-wordmark.png`), page titles, headings and text; Cogita Scan is now Cogita Scan; the privacy policy names Cogita Chain. Technical names are unchanged (chain ID `cogito-testnet-1`, `.cog` names, `cogito_*` AI tools, `COGITO_*` settings, the `cogito-wallet` package) and so is the motto *Cogito, ergo sum*.
- X profile linked: https://x.com/cogitachain (site footer, README). Website https://cogitachain.com set as the package and MCP registry homepage.
- **Website updated for browser mining:** *Start mining* buttons go to `/mine`; new how-it-works steps; three ways to mine (browser, connector, installed wallet); an "Any AI" platform card; roadmap marks the testnet live; FAQ on keys, any-AI mining and invites. Cogita Scan's mining card links to `/mine`. All pages say COGITA.
- Scripts and styles are served with `no-cache` so site updates show at once; images cache for a day.
- **The coin is now called COGITA** (was COGI); the project and network stay **Cogita**. Display-only: amounts, hashes and signatures are unchanged, so existing chains keep working and nobody needs to reset. API field names such as `roundRewardCogi` and `priceCogi` are unchanged for compatibility. `cogita` joins the reserved names. Older changelog and journal entries keep the old name as history.

### Fixed
- **Windows server: no more changing address alongside your domain.** Setup takes `-PublicUrl https://yourdomain`; when Cloudflare's tunnel service carries the domain, the supervisor no longer opens a free `trycloudflare.com` tunnel and reports the permanent address. Setup now remembers `-PublicUrl` and `-TunnelToken` between runs (re-running it to update used to drop the token), and `stop.ps1` no longer stops Cloudflare's own tunnel service.
- **Referral points lost to rounding:** each credit was rounded down on its own, so 2% of a typical 30-point solve (0.6) paid 0 every time and the 5% layer lost most of its share. Fractions now carry forward per referrer (hundredths of a point). Points are derived state (not in the state root), so every node recomputes the corrected totals from the existing blocks.
- Streaks shown on the leaderboard and address pages now drop to 0 once they can no longer continue (more than 3 rounds since the last correct answer), matching how points are awarded.
- **Windows setup failed on a default Windows install** ("running scripts is disabled on this system" at `npm.ps1`). Setup now allows scripts for its own PowerShell window only (`-Scope Process`, nothing changed system-wide), calls `npm.cmd`, and the status/stop commands it prints and `docs/DEPLOY.md` include `-ExecutionPolicy Bypass`. Found on the first real run on the Cogita server.
- Test helper started its simulated chain on a fixed date (5 Dec 2026) while the mempool checks against the real clock, so the device daily-limit test began failing on 6 Dec. The helper now starts at the current hour.

## [0.4.0] - 2026-12-05

Consensus changes since 0.3.0 (replay protection, public key sent once): a testnet started from 0.3.0 data must be reset.

### Added
- **Connector directory readiness:** every MCP tool now has a title and `readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint` annotations (no tool is destructive: sends, referrers and names are approval requests). An automated test enforces this for all tools, plus names ≤ 64 characters.
- **npm package `cogito-wallet`** (not yet published): `npx cogito-wallet <command>` for the wallet CLI and `cogito-mcp` for the connector; `mcpName` and a registry-valid `server.json` for the official MCP Registry. The connector's instructions show `npx cogito-wallet …` when installed from npm and `npm run wallet -- …` in the code folder.
- **Privacy policy** (`docs/PRIVACY.md`) and a **connector submission and reviewer pack** (`docs/CONNECTOR_SUBMISSION.md`): directory status, tool table, example prompts, test-account steps, checklist and publishing steps.
- **One-command Windows server hosting** (`scripts/windows/setup.ps1`): installs Node.js, Git and cloudflared via winget, sets up the code and a separate data folder for keys and chain, keeps the server awake on mains power (lid closed too), and starts the node plus a Cloudflare tunnel now and at every log-in. A supervisor restarts the node or tunnel if they stop, and records the public address. `status.ps1` and `stop.ps1` handle day-to-day checks; re-running setup updates. The node binds to `127.0.0.1` only, so no ports are opened.

### Changed
- **[consensus] Public key sent once:** a key's first transaction carries its public key; the chain then remembers it (root keys in account state and `stateRoot`, device/mining keys from registration) and later transactions name the key with `signer` (or nothing, for the root key) instead. Typical transfers drop from 14.8 KB to 9.6 KB in JSON. The wallet, AI connector and faucet do this automatically; `/api/account` reports `rootKeyKnown`. 2 new tests (30 total).
- Node start-up explains how to reset when saved chain data predates a consensus change; `docs/DEPLOY.md` has reset steps.

### Security
- **[consensus] Replay protection across chains and resets:** every transaction now carries the `genesis` hash of the chain it was signed for, and the signature covers it (signing label `COGITO_TX_V2`). A transaction signed on an old testnet (before a reset, when nonces restart at 0) or on another network is refused with "genesis mismatch". Wallets fetch the genesis hash from the node (`/api/status` now includes `genesisHash`). **Testnet must be reset and wallets updated.**
- Tests for replay after a reset and for double spending (same tx, same nonce, overspend); 28 tests total with the integration tests.

### Added
- **Dev-only fast chain:** `COGITO_DEV_FAST=1` runs `cogito-devnet` (own chainId, 1 s blocks, 2 s faucet cooldown). Testnet parameters unchanged; a devnet node refuses testnet data.
- **Integration tests** (`test/integration.test.ts`): boot a real node on the devnet and drive the wallet CLI and MCP connector end to end: faucet, cooldown and typo refusals, transfer A→B, garbage tx rejection, and a full mining round via MCP (commit, auto-reveal, reward, points, leaderboard). ~10 s.
- **Explorer in the dashboard:** one search box for addresses, `name.cog`, tx hashes, block heights and block hashes (typos get the checksum message). Hash-routed pages: `#/tx/…`, `#/address/…` (balance, points, names, keys, recent txs), `#/block/…` (prev/next), `#/round/…` (puzzle, seed, solvers). Leaderboards, blocks and rounds now link into them. Works at phone width.
- `GET /api/block/:hash` (block by hash as well as by height).
- MCP wallet reveals due answers at least twice per block (no change on testnet: still every 5 s).
- **Spam protection (node policy, not consensus):** per-IP token-bucket rate limit on `POST /api/tx` (default 30/min, burst 20) and a mempool cap (default 5,000), with `429`/`503` and `Retry-After`. Configurable via `COGITO_TX_RATE_PER_MIN`, `COGITO_TX_RATE_BURST`, `COGITO_MEMPOOL_MAX`, `COGITO_TRUST_PROXY`. Followers forward the client IP and time out after 15 s.
- 2 new tests (18 total).

### Fixed
- Dashboard no longer scrolls sideways on phones (long setup command now wraps).
- CLI `answer` shows the real reveal delay instead of a fixed "~40s".

### Docs
- **Whitepaper v0.3**: full rewrite covering threat model, addresses v2, key system, Cogita names (mainnet carry-over policy), Proof of Thought, Season 1 points, 3-layer referrals, consensus, fast finality with bandwidth/storage maths, verifiability and measured costs, with citations.
- **`docs/Cogita-Whitepaper.pdf`**: branded PDF, built by `scripts/whitepaper-pdf.cjs`; linked from the README.
- **CogitaCog #5–#11**: v0.2 and v0.3 what-and-why, test results, whitepaper, rate limits, devnet/integration tests/explorer, replay fix.
- **CogitaCog #5–#8**: what was built in v0.2 and v0.3 and why, test results, and the whitepaper work.

## [0.3.0] - 2026-12-04

### Added
- **Cogita names (`name.cog`)**: `name_claim`, `name_transfer`, `name_release` transactions; 3–20 chars (a–z, 0–9, single hyphens); claim price burned by length (3: 200, 4: 50, 5+: 10 COGI); max 3 per account; reserved list; names usable anywhere an address is (send, refer, faucet, explorer, AI connector).
- **[consensus] Earn your name:** claiming unlocks after 5 correct puzzle answers (anti-squatting); receiving a transferred name is always allowed.
- **Policy:** names claimed on the testnet carry over to mainnet, subject to mainnet rules published at launch.
- API: `/api/name/:name`, `/api/resolve/:query`, `/api/names`; dashboard name checker, names in leaderboards, names-claimed counter.

### Changed
- **[consensus] Address format v2:** `cog87_` + full 64-hex SHA3-256 + `_` + 4-char checksum. Typos fail validation everywhere, including at the protocol level.

## [0.2.0] - 2026-12-04

### Added
- **Key system:** 24-word recovery phrase (BIP39, 256-bit); deterministic root, device and mining keys; password-encrypted keystore (scrypt + AES-256-GCM); `COGITO1-` encrypted backup string that is safe to copy and paste.
- **On-chain account keys:** `key_add` / `key_remove` transactions; root, device (daily limit) and mining (answers only, expiry) roles; rewards always go to the account.
- **AI asks, human approves:** the MCP connector holds only a mining key; sends and referrer changes become approval requests (`approvals`, `approve`, `reject`).
- **Season 1 points:** 10 × difficulty, streak bonus up to +25, 1,000/day cap.
- **3-layer referrals:** 10% / 5% / 2% of referrals' mining points from a separate pool; activation after 10 solves on 3 days; referrer must be active; 500/day cap; no cycles.
- Account history API and `history` command; referral and streak columns on the dashboard.

### Changed
- Every wallet network call times out after 15 s; the CLI fails fast when no password and no terminal are available.
- Block timestamps must increase and can't run ahead of a node's clock.
- **Consensus change:** testnet state from v0.1 must be reset.

## [0.1.1] - 2026-12-04

### Added
- **User Guide** (`docs/USER_GUIDE.md`): setup for Claude Desktop, Claude Code, Cursor, VS Code, Gemini CLI and Codex CLI, plus mining, transfers, backups, security, troubleshooting and FAQ.
- `npm run connect`: prints ready-made configs; `--install <app>` writes them (with backup).
- **Remote mode** for the MCP wallet (`npm run mcp -- --http`): web and mobile AI apps can use it as a custom connector while the key stays on your computer.
- `bin/` launchers so AI apps start the wallet with plain `node`.
- Wallet CLI: branded output, `backup` / `import`, and `send`/`faucet` wait for confirmation and report finality time.

### Changed
- Dashboard and README point to the User Guide and the new connect flow.

## [0.1.0] - 2026-12-04

### Added
- ML-DSA-87 (FIPS 204) signatures with algorithm-tagged addresses (`cog87_…`); ML-DSA-65 also allowed.
- Proof of Thought mining: deterministic puzzles from block hashes, commit-reveal, equal reward split, points and "Genesis Miner" badges.
- Validator and follower node with JSON API and faucet.
- Explorer and live AI mining leaderboard dashboard.
- MCP wallet connector for AI clients, plus a wallet CLI.
- Whitepaper, deployment guide, Dockerfile and tests.
