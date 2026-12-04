# Changelog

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
