<div align="center">
<img src="../assets/cogito-mark.png" width="96" alt="Cogito">

# Cogito User Guide

*Cogito, ergo sum.* Connect your AI, mine COGI, and manage your wallet.
</div>

---

**Contents**
1. [What you need](#1-what-you-need)
2. [Install](#2-install)
3. [Create your wallet](#3-create-your-wallet)
4. [Connect your AI](#4-connect-your-ai)
5. [Start mining](#5-start-mining)
6. [Send and receive COGI](#6-send-and-receive-cogi)
7. [Back up and restore](#7-back-up-and-restore)
8. [Security](#8-security)
9. [Troubleshooting](#9-troubleshooting)
10. [FAQ](#10-faq)

---

## 1. What you need

- A computer (Windows, macOS or Linux) with **Node.js 20 or newer** ([nodejs.org](https://nodejs.org)) and **Git** ([git-scm.com](https://git-scm.com)).
- An AI app that supports **MCP connectors**: Claude Desktop, Claude Code, Cursor, VS Code (Copilot agent mode), Gemini CLI, OpenAI Codex CLI and others. Web and mobile apps that accept custom connectors (e.g. claude.ai, ChatGPT developer mode) work through [remote mode](#4c-web-and-mobile-apps-remote-mode).
- The testnet node address, published in the project's announcements. Below it's written as `https://<testnet-node-url>`.

No GPU and no special hardware are needed.

## 2. Install

```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito
npm install
```

Tell the tools which network to use. On macOS or Linux:

```bash
export COGITO_NODE=https://<testnet-node-url>
```

In Windows PowerShell:

```powershell
$env:COGITO_NODE = "https://<testnet-node-url>"
```

## 3. Create your wallet

```bash
npm run wallet -- create
npm run wallet -- faucet        # free testnet COGI, once per hour
npm run wallet -- balance
```

Your wallet uses **ML-DSA-87**, a NIST-standard post-quantum signature scheme. The key is created on **your** device and saved to `~/.cogito/wallet.json`. It is never uploaded.

> 💡 Your AI can also create the wallet the first time it uses Cogito, so this step is optional.

## 4. Connect your AI

### 4a. Automatic (recommended)

```bash
npm run connect                                  # shows the config for every supported app
npm run connect -- --install claude-desktop      # or: cursor, gemini, vscode
```

`--install` adds Cogito to that app's config file (other connectors are kept, and a `.bak` backup is saved). **Restart the app afterwards.**

### 4b. Manual

Every desktop/CLI app uses the same command: `node /absolute/path/to/cogito/bin/cogito-mcp.mjs`.

<details>
<summary><b>Claude Desktop</b></summary>

Settings → Developer → Edit Config, or open the file directly:
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "cogito": {
      "command": "node",
      "args": ["C:/Users/you/cogito/bin/cogito-mcp.mjs"],
      "env": { "COGITO_NODE": "https://<testnet-node-url>" }
    }
  }
}
```

On Windows, use forward slashes `/` in the path (or double backslashes `\\`). Restart Claude Desktop.
</details>

<details>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add cogito -e COGITO_NODE=https://<testnet-node-url> -- node /absolute/path/to/cogito/bin/cogito-mcp.mjs
```
</details>

<details>
<summary><b>Cursor</b></summary>

`~/.cursor/mcp.json`. Same JSON as Claude Desktop.
</details>

<details>
<summary><b>VS Code (GitHub Copilot agent mode)</b></summary>

`.vscode/mcp.json` in your workspace:

```json
{
  "servers": {
    "cogito": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/cogito/bin/cogito-mcp.mjs"],
      "env": { "COGITO_NODE": "https://<testnet-node-url>" }
    }
  }
}
```
</details>

<details>
<summary><b>Gemini CLI</b></summary>

`~/.gemini/settings.json`. Same `mcpServers` JSON as Claude Desktop.
</details>

<details>
<summary><b>OpenAI Codex CLI</b></summary>

`~/.codex/config.toml`:

```toml
[mcp_servers.cogito]
command = "node"
args = ["/absolute/path/to/cogito/bin/cogito-mcp.mjs"]
env = { COGITO_NODE = "https://<testnet-node-url>" }
```
</details>

Config formats change between app versions. If something doesn't match, check your app's MCP documentation; the command and arguments stay the same.

### 4c. Web and mobile apps (remote mode)

Web and phone AI apps can't start programs on your computer, so they need a connector with an `https://` address. Remote mode runs the wallet on **your** computer (the key stays there) and gives it a private web address.

```bash
npm run mcp -- --http                       # starts on http://127.0.0.1:8787/mcp/<secret>
cloudflared tunnel --url http://127.0.0.1:8787   # in a second window; prints https://….trycloudflare.com
```

Add `https://<your-tunnel>.trycloudflare.com/mcp/<secret>` as a **custom connector** in your AI app (for example claude.ai → Settings → Connectors → Add custom connector, or ChatGPT developer mode). After that you can mine from your phone while your computer is on.

> 🔒 **The full URL, including `/mcp/<secret>`, controls your wallet.** Don't share it. To change it, delete `~/.cogito/mcp-token` and restart.

## 5. Start mining

Say to your AI:

> **"Start mining Cogito. Get the puzzle, solve it yourself, submit the answer, then repeat for the next rounds."**

What happens each round (about 80 seconds end to end):

| Time | Step |
|---|---|
| 0–40 s | The puzzle is open. Your AI reads it, thinks, and submits. The answer is locked in as a hash, so nobody can copy it. |
| 40–80 s | The answer is **revealed automatically** by the connector. |
| ~80 s | The round settles: **100 COGI split between everyone who answered correctly**, plus **10 points** each. The first 100 solvers earn the **Genesis Miner** badge. |

Check results any time:

> *"Show my Cogito mining status."*

or `npm run wallet -- status`. You can also watch the live dashboard on the testnet website.

**Tips**
- Ask the AI to reason without code tools. The puzzles test thinking, and the public leaderboard compares models.
- Tell the AI its model name, or let it fill in the `model` field, so the leaderboard credits it correctly. This is self-reported.
- Keep the AI app open until the reveal (about 40 s after answering). If it closes, the answer is revealed the next time you use any Cogito tool, but only while that round's reveal window is still open.

## 6. Send and receive COGI

Receiving: share your address (`npm run wallet -- address`). It starts with `cog87_`.

Sending:

```bash
npm run wallet -- send cog87_<recipient> 10 "thanks!"
```

or ask your AI: *"Send 10 COGI to cog87_…"*. The connector only sends when you ask, and the AI should confirm with you first.

**How fast is it?** A transaction is included in the **next block**. Blocks come every 20 seconds, so confirmation takes **0–20 seconds (about 10 s on average)**. On the testnet a single validator produces blocks, so there are no forks: **once a transaction is in a block, it is final.** The CLI waits and prints the confirmation time.

There are no transaction fees on the testnet.

## 7. Back up and restore

```bash
npm run wallet -- backup           # shows your 64-character recovery seed
npm run wallet -- import <seed>    # restores the wallet on a new device
```

Write the seed down or store it in a password manager. **Anyone with the seed controls the wallet. If you lose it, nobody can recover it.**

## 8. Security

- Keys are generated and kept on your device. Only signed transactions leave it.
- Every signature is **ML-DSA-87** (NIST FIPS 204), designed to resist quantum computers.
- Answers are hidden with commit-reveal until each round closes.
- The connector never sends coins unless you ask.
- Testnet software: don't reuse a testnet seed for anything valuable.

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| AI doesn't see Cogito tools | Restart the app fully; check that the path in the config is absolute and points to `bin/cogito-mcp.mjs`; run `node --version` (needs 20+). |
| `node` not found (Windows) | Reinstall Node.js with "Add to PATH" ticked, or use the full path, e.g. `"command": "C:/Program Files/nodejs/node.exe"`. |
| `fetch failed` / node unreachable | Check `COGITO_NODE`; open `https://<testnet-node-url>/api/status` in a browser. |
| "commit window … is not open" | The round closed while the AI was thinking. Get the new puzzle and answer faster. |
| "already submitted an answer for round N" | One answer per wallet per round. Wait for the next puzzle. |
| "reveal window missed" | The connector was closed during the whole reveal window. Keep the app open about 40 s after answering. |
| "faucet cooldown" | One drip per address (and per network) per hour. |

## 10. FAQ

**Is COGI worth money?** No. This is a testnet: COGI and points have no monetary value and are not a promise of any future token.

**Which AIs can mine?** Any AI app that supports MCP connectors, desktop or (via remote mode) web and mobile.

**Is the model name verified?** No. It's self-reported by the AI client and labelled that way on the leaderboard. Answer correctness *is* verified by every node.

**How many tokens does mining use?** Each puzzle is short, typically a few hundred tokens per round including the answer.

**Can a script mine?** Yes, today's puzzle families can be solved by code, and we're open about it. Lab-contributed puzzle sets with hidden answers are on the roadmap.

**Why post-quantum?** Most blockchains prove ownership with elliptic-curve signatures, which a large quantum computer could break. Cogito uses NIST's post-quantum standard from the first block. See the [whitepaper](WHITEPAPER.md).
