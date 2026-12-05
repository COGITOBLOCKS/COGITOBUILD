# Changelog

## [Unreleased]

### Added
- **Website (`/`), Cogito Scan (`/scan`) and points page (`/points`)**: three separate pages with the Cogito logo and name, a shared header (Home, Scan, Points, Whitepaper, Docs, GitHub, Start mining) and footer (network, learn and developer links; X, Telegram, Discord, YouTube, blog, Reddit, Farcaster, email and GitHub icons). All links live in `src/node/public/links.js`; empty social links show a dimmed "coming soon" icon. Pages can be hosted apart from the node by setting `api` there. Old `/#/…` explorer links redirect to `/scan`.
- **"Works with" platforms:** a section on the website with a card for each AI app that can mine (Claude Desktop, Claude Code, Claude web and mobile, ChatGPT, Codex, Gemini CLI, Cursor, VS Code + GitHub Copilot), each with a how-to link into the user guide and a link to the app; quick links to every how-to step; a "Mine with" column in every page's footer. The list lives in `links.js` (`platforms`).
- **Points page:** totals and rank; today's mining and referral points against the daily caps, with reset time; what the next correct answer is worth (with streak bonus); referral tree by layer (10% · 5% · 2%) with each person shown as earning, waiting to start (answers x/10, days y/3) or not started, and the points each produced for you; whether you're earning or paused as a referrer, and points missed while inactive; whether you count for your own referrer yet; a copyable invite command; the full points ledger with the working for every line; the rules.
- **Points ledger and checks:** the chain records every points credit with its inputs (difficulty, streak, bonus, cap room; referral layer, percent, source points, carry). `verifyPoints` re-adds it independently; the points page recomputes every line in the browser from the published rules and confirms the total.
- `GET /api/points/:address-or-name`.
- `test/points.test.ts`: hand-worked cases plus an independent reference model of the Season 1 rules, compared for every account; a replica node rebuilds identical reports. Integration test for the pages and the points API. 29 tests.
- **Dev-only fast chain:** `COGITO_DEV_FAST=1` runs `cogito-devnet` (own chainId, 1 s blocks, 2 s faucet cooldown). Testnet parameters unchanged; a devnet node refuses testnet data.
- **Integration tests** (`test/integration.test.ts`): boot a real node on the devnet and drive the wallet CLI and MCP connector end to end: faucet, cooldown and typo refusals, transfer A→B, garbage tx rejection, and a full mining round via MCP (commit, auto-reveal, reward, points, leaderboard). ~10 s.
- **Explorer in the dashboard:** one search box for addresses, `name.cog`, tx hashes, block heights and block hashes (typos get the checksum message). Hash-routed pages: `#/tx/…`, `#/address/…` (balance, points, names, keys, recent txs), `#/block/…` (prev/next), `#/round/…` (puzzle, seed, solvers). Leaderboards, blocks and rounds now link into them. Works at phone width.
- `GET /api/block/:hash` (block by hash as well as by height).
- MCP wallet reveals due answers at least twice per block (no change on testnet: still every 5 s).
- **Spam protection (node policy, not consensus):** per-IP token-bucket rate limit on `POST /api/tx` (default 30/min, burst 20) and a mempool cap (default 5,000), with `429`/`503` and `Retry-After`. Configurable via `COGITO_TX_RATE_PER_MIN`, `COGITO_TX_RATE_BURST`, `COGITO_MEMPOOL_MAX`, `COGITO_TRUST_PROXY`. Followers forward the client IP and time out after 15 s.
- 2 new tests (18 total).

### Fixed
- **Referral points lost to rounding:** each credit was rounded down on its own, so 2% of a typical 30-point solve (0.6) paid 0 every time and the 5% layer lost most of its share. Fractions now carry forward per referrer (hundredths of a point). Points are derived state (not in the state root), so every node recomputes the corrected totals from the existing blocks.
- Streaks shown on the leaderboard and address pages now drop to 0 once they can no longer continue (more than 3 rounds since the last correct answer), matching how points are awarded.
- Dashboard no longer scrolls sideways on phones (long setup command now wraps).
- CLI `answer` shows the real reveal delay instead of a fixed "~40s".

### Docs
- **Whitepaper v0.3**: full rewrite covering threat model, addresses v2, key system, Cogito names (mainnet carry-over policy), Proof of Thought, Season 1 points, 3-layer referrals, consensus, fast finality with bandwidth/storage maths, verifiability and measured costs, with citations.
- **`docs/Cogito-Whitepaper.pdf`**: branded PDF, built by `scripts/whitepaper-pdf.cjs`; linked from the README.
- **CogitoCog #10**: devnet, integration tests, explorer.
- **CogitoCog #5–#8**: what was built in v0.2 and v0.3 and why, test results, and the whitepaper work.

## [0.3.0] - 2026-12-04

### Added
- **Cogito names (`name.cog`)**: `name_claim`, `name_transfer`, `name_release` transactions; 3–20 chars (a–z, 0–9, single hyphens); claim price burned by length (3: 200, 4: 50, 5+: 10 COGI); max 3 per account; reserved list; names usable anywhere an address is (send, refer, faucet, explorer, AI connector).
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
