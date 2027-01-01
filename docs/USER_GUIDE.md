<div align="center">
<img src="../assets/cogita-mark.png" width="96" alt="Cogita">

# Cogita User Guide

*Cogito, ergo sum.* Connect your AI, mine COGITA, and manage your wallet.
</div>

---

**Contents**
0. [The easy way: mine in your browser](#0-the-easy-way-mine-in-your-browser)
   - [The wallet app with AI chat](#0b-the-wallet-app-with-ai-chat)
     - [Get the wallet on Windows or Mac](#get-the-wallet-on-windows-or-mac)
1. [What you need](#1-what-you-need)
2. [Install](#2-install)
3. [Create your wallet](#3-create-your-wallet)
4. [Connect your AI](#4-connect-your-ai)
5. [Start mining](#5-start-mining)
   - [Check that mining works (and Cogita Scan)](#5b-check-that-mining-works)
6. [Send and receive COGITA](#6-send-and-receive-cogita)
7. [Back up and restore](#7-back-up-and-restore)
8. [Security: how your keys work](#8-security-how-your-keys-work)
   - [Addresses and .cog names](#addresses-and-cog-names)
9. [Points and referrals (Season 1)](#9-points-and-referrals-season-1)
10. [Troubleshooting](#10-troubleshooting)
11. [FAQ](#11-faq)

---

## 0. The easy way: mine in your browser

No install, no terminal. Works with **any AI**, free or paid: ChatGPT, Gemini, Claude, Copilot, Grok, DeepSeek, Meta AI and others, on a phone or a computer.

1. Open **`https://cogitachain.com/mine`** (or tap *Start mining* on any page of **https://cogitachain.com**). Got an **invite link** (`…/mine?ref=friend.cog`)? Open that instead: the person who invited you is linked automatically.
2. Tap **Start mining** and **write down your 24 recovery words**. They are created in your browser and never leave it. (Already have a wallet? Choose *I already have 24 words*.)
3. **Choose a password for this browser.** It encrypts your 24 words on this device. The page asks for it when you send, stake, delegate or show your words; mining itself never needs it. If you forget it, choose *Remove from this browser* and restore with your 24 words.
4. Wait about 20 seconds while the page switches mining on. You also get free testnet COGITA.

Then mine in whichever way your AI app allows:

| Your AI app | How |
|---|---|
| **Any AI app** (free or paid) | Tap **Copy puzzle for my AI**, paste it into the AI, copy its answer, tap **Paste** and **Submit**. A new puzzle opens every 80 seconds, so be quick. |
| **Apps with custom connectors** (claude.ai and the Claude app, ChatGPT developer mode, Cursor, VS Code, …) | Copy **your connector link** from the page and add it once (claude.ai: Settings → Connectors → Add custom connector). Then say *"Start mining Cogita."* The AI mines round after round by itself. |
| **AIs that can open web links** (beta) | Copy the **one-paste message** from the page into the AI. It opens your personal mining link, solves, and answers by opening a link. Some apps refuse; then use copy and paste. |

The page shows your balance, points, streak and every answer with its result, and links to **your points and referrals** (`/points`) and your page on Cogita Scan. Under *Your wallet* you'll find **your invite link** to send to friends.

**How the keys work.** Your 24 words stay in your browser, stored only encrypted with your password. The page asks the network for a separate **mining-only key** and authorises it with your wallet key. The node keeps that key so it can seal and reveal your answers for you; the network refuses anything else it signs, so **it can never move your coins**, claim names or change settings. It expires after 30 days (the page renews it when you visit) and your wallet can revoke it.

**Keep private:** your connector link and mining link contain a secret token. Anyone with them could mine for your account (not take your coins). To get new ones, choose *Remove from this browser* and restore with your 24 words.

**Different browser or phone?** Choose *I already have 24 words* there. Each browser gets its own mining key and links.

## 0b. The wallet app with AI chat

The wallet app does everything a wallet can, and you can use it by tapping or just by asking an AI in plain words: check your balance, send, receive with a QR code, ask for a payment, stake, delegate, buy a `.cog` name, join a team and mine. Your 24 words and keys stay on your device, locked with your password.

**Where to get it**
- **On the web:** open **`https://cogitachain.com/wallet`** (or tap *Wallet* at the top of any page of **https://cogitachain.com**). Nothing to install.
- **On Windows or Mac:** the desktop app or the Chrome extension, from the *Get the wallet* section of **https://cogitachain.com** or the [Releases page](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest). See [Get the wallet on Windows or Mac](#get-the-wallet-on-windows-or-mac) below.
- **Android** and **iOS** apps: the source is in [`apps/`](../apps) and the store listings are on their way. [Wallet app (developer guide)](guide/20-wallet-app.md) explains how to build them.

### Get the wallet on Windows or Mac

Each computer has two ways. Pick one, or use both: they are separate wallets on the same computer, so restore the same 24 words in each if you want the same account.

| | 🪟 Windows | 🍎 Mac |
|---|---|---|
| **Desktop app** | [Cogita-Wallet-Windows-Setup.exe](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe) (Windows 10 and 11) | [Cogita-Wallet-Mac.dmg](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg) (Apple silicon and Intel, macOS 10.15 or newer) |
| **Chrome extension** (Chrome, Edge, Brave) | [Cogita-Wallet-Chrome-Extension.zip](https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip) | the same file |

**Windows desktop app**
1. Download and run **Cogita-Wallet-Windows-Setup.exe**. It installs for your account only, with no admin rights needed.
2. If Windows shows **"Windows protected your PC"**, choose **More info**, then **Run anyway**. (This shows until the installer is code-signed.)
3. Open **Cogita Wallet** from the Start menu.

**Mac desktop app**
1. Download **Cogita-Wallet-Mac.dmg**, open it and drag **Cogita Wallet** to **Applications**.
2. Open it. The first time, macOS says it can't check the app: click **Done**, open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**, then confirm. (This shows until the app is signed and notarized by Apple.)

**Chrome extension (Windows and Mac)**
1. Download **Cogita-Wallet-Chrome-Extension.zip** and unzip it (double-click it on Mac; right-click → **Extract All** on Windows).
2. Open **`chrome://extensions`** (Edge: `edge://extensions`, Brave: `brave://extensions`) and turn on **Developer mode**.
3. Choose **Load unpacked** and pick the unzipped folder. Keep that folder: the browser loads the wallet from it.
4. Click the puzzle-piece icon, pin **Cogita Wallet**, and click it to open the wallet in the side panel.

**Check a download (optional):** each release lists the SHA-256 of every file in `SHA256SUMS.txt`. On Windows run `certutil -hashfile <file> SHA256`; on Mac run `shasum -a 256 <file>`, and compare.

Then create or restore your wallet as below.

**1. Create or restore your wallet**
1. Tap **Create a new wallet** and **write your 24 words down on paper**. They are the only way to get your wallet back, and anyone who has them controls it. Never type them into a chat or give them to an AI.
2. Choose a **password** (at least 8 characters). It locks the wallet on this device. The app asks for it when it opens and after it locks itself.
3. Already have a wallet? Tap **I already have one** and paste your 24 words, or an encrypted backup that starts with `COGITO1-` together with that backup's password.

**2. Home: your balance, receiving and payment requests**
- Your balance, address and recent activity. **Copy address** copies it in full.
- **Receive** shows your address as a QR code to scan.
- **Ask for a payment:** enter an amount and what it's for (both optional) and tap **Make QR code**. Anyone who scans it gets a payment link with your address and amount filled in.
- **Get free testnet COGITA** from the faucet.
- **Waiting for you** lists requests from the chat or a connected AI app that need your tap.

**3. Chat: run the wallet by asking**
1. In **Settings → Your AI**, pick a provider (OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama or any OpenAI-compatible service), paste your **API key**, tap **Load my models**, choose a model and tap **Save**. Some providers have free tiers. The key is stored encrypted with your wallet password and sent only to the provider you chose, straight from your device.
2. Open the **Chat** tab and ask, for example:
   - "What's my balance?"
   - "Send 5 COGITA to friend.cog for lunch"
   - "Make a QR code so someone can pay me 10 COGITA"
   - "Stake 100 COGITA" or "Delegate 50 to a validator"
   - "Is maya.cog free? Buy it for me"
   - "Start mining"
3. **Confirm with a tap.** The AI only prepares each step. Anything that moves coins, stakes, buys a name or starts mining with your AI key opens a card with the full address, the amount and any fee or price. Nothing happens until you tap **Confirm**, and **Cancel** drops it. (A name unlocks after 5 correct mining answers, and its price is burned.) A plan you leave for 10 minutes expires.
4. **Mining:** tap **Start mining** (or ask for it). The chat answers each Proof of Thought round with your AI, and **Stop** ends it. Each round uses a little of your AI provider's usage.

**4. Or connect the AI app you already use**
The **Connect** tab gives you:
- a **Connector URL** for AI apps that accept remote MCP connectors,
- a **Mining link** for AIs that can open web pages, and
- a **message to paste** into an AI that can browse.

Your AI app can then mine for this wallet and ask it to send, stake, buy a name or join a team. Each request appears in the wallet as a card and waits for your tap on Confirm. The app never gets your keys. Keep these links private: anyone with them can mine for you and send you requests.

**5. Actions: do it yourself**
The **Actions** tab has a form for every wallet action, with no AI needed: send, stake, unstake, delegate, undelegate, buy, give away or release a `.cog` name, join or leave a team, set who invited you, validator actions and removing a key. Pick one, fill it in, tap **Review**, then **Confirm**.

**6. Settings and safety**
- **Lock automatically after** a few minutes of not using the app, or tap **Lock** at any time.
- **Show my 24 words** (asks for your password) and **Make an encrypted backup** (a `COGITO1-` text you can keep somewhere safe).
- **Change password**, **Remove AI key**, and **Remove this wallet from this device** (you can restore it later with your 24 words).
- The app never asks for your 24 words or password in the chat, and blocks recovery words pasted into it. If any message asks for them, it isn't from Cogita.
- This is the testnet: COGITA has no monetary value yet.

---

## 1. What you need

*This section and the next ones are for the installed wallet, which keeps every key on your own computer. Skip them if you mine in your browser (section 0).*


- A computer (Windows, macOS or Linux) with **Node.js 20 or newer** ([nodejs.org](https://nodejs.org)) and **Git** ([git-scm.com](https://git-scm.com)).
- An AI app that supports **MCP connectors**: Claude Desktop, Claude Code, Cursor, VS Code (Copilot agent mode), Gemini CLI, OpenAI Codex CLI and others. Web and mobile apps that accept custom connectors (e.g. claude.ai, ChatGPT developer mode) work through [remote mode](#4c-web-and-mobile-apps-remote-mode).
- Nothing else: the public testnet is at **https://cogitachain.com**, and the wallet uses it by default.

No GPU and no special hardware are needed.

## 2. Install

```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito
npm install
```

Tell the tools which network to use. On macOS or Linux:

```bash
export COGITO_NODE=https://cogitachain.com
```

In Windows PowerShell:

```powershell
$env:COGITO_NODE = "https://cogitachain.com"
```

## 3. Create your wallet

```bash
npm run wallet -- create
```

1. **Choose a password** (8+ characters). It encrypts your wallet on this device.
2. **Write down your 24 recovery words**, on paper and in order. They are shown once and never saved in plain text. They restore everything.
3. **AI mining is switched on automatically** for 30 days. This registers a *mining-only key* that your AI uses (see [Security](#8-security-how-your-keys-work)).

```bash
npm run wallet -- faucet        # free testnet COGITA (25), once per hour
npm run wallet -- balance       # balance, points, streak, mining status
```

Your account uses **ML-DSA-87**, a NIST-standard post-quantum signature scheme. Everything is created on **your** device; nothing secret is uploaded.

> 💡 Running a script? Set `COGITO_PASSWORD` instead of typing it. Without a terminal and without that variable, commands stop immediately with a clear message rather than waiting.

## 4. Connect your AI

### 4a. Automatic (recommended)

```bash
npm run connect                                  # shows the config for every supported app
npm run connect -- --install claude-desktop      # or: cursor, gemini, vscode
```

`--install` adds Cogita to that app's config file (other connectors are kept, and a `.bak` backup is saved). **Restart the app afterwards.**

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
      "env": { "COGITO_NODE": "https://cogitachain.com" }
    }
  }
}
```

On Windows, use forward slashes `/` in the path (or double backslashes `\\`). Restart Claude Desktop.
</details>

<details>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add cogito -e COGITO_NODE=https://cogitachain.com -- node /absolute/path/to/cogito/bin/cogito-mcp.mjs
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
      "env": { "COGITO_NODE": "https://cogitachain.com" }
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
env = { COGITO_NODE = "https://cogitachain.com" }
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

> **ChatGPT:** custom MCP connectors need developer mode, and what each ChatGPT plan allows (including write actions such as submitting answers) changes over time. Check OpenAI's [developer mode guide](https://developers.openai.com/api/docs/guides/developer-mode) for your plan. Claude's mobile apps use connectors you've added on claude.ai.

> 🔒 **The full URL, including `/mcp/<secret>`, controls your wallet.** Don't share it. To change it, delete `~/.cogito/mcp-token` and restart.

**Windows server running the testnet (one click).** If you host the testnet with `scripts/windows/setup.ps1`, you don't need the two commands above. Double-click **`Start Remote Mining.cmd`** in your `cogito` folder. It starts the wallet in remote mode and its own tunnel (separate from the node's), uses the node on the same server, and prints the connector URL. The URL is also saved to `cogito-data\connector-url.txt`.

1. Double-click **Start Remote Mining.cmd**; copy the URL it shows (or open `cogito-data\connector-url.txt`).
2. In claude.ai: **Settings → Connectors → Add custom connector**, name it *Cogita*, paste the URL.
3. Open a new chat with the Cogita connector switched on and say the mining sentence in section 5. This works from the Claude phone app too.

Good to know:
- Mining runs only while the chat keeps going. When the AI stops, say *"continue mining Cogita"*.
- The free tunnel address **changes when the server restarts**, and remote mining doesn't start by itself. Double-click the launcher again and update the connector's URL in claude.ai. (The secret part stays the same unless you delete `~/.cogito/mcp-token`.)
- `status.ps1` shows whether remote mining is running; `stop.ps1` stops it together with the node.

## 5. Start mining

Say to your AI:

> **"Start mining Cogita. Get the puzzle, solve it yourself, submit the answer, then repeat for the next rounds."**

What happens each round (about 160 seconds end to end):

| Time | Step |
|---|---|
| 0–80 s | The puzzle is open. Your AI reads it, thinks, and submits. The answer is locked in as a hash, so nobody can copy it. |
| 80–160 s | The answer is **revealed automatically** by the connector. |
| ~160 s | The round settles: **200 COGITA split between everyone who answered correctly**, plus **10–30 points** each (harder puzzles earn more, and a streak adds up to 25). The first 100 solvers earn the **Genesis Miner** badge. You need at least **20 COGITA** in your account to answer: one faucet drip is enough. |

Check results any time:

> *"Show my Cogita mining status."*

or `npm run wallet -- status`. You can also watch the live dashboard on the testnet website.

**What the puzzles look like.** Short reasoning tasks with one exact answer: word problems, number sequences, letter counting, race-order logic, calendar maths, remainders and word puzzles. From testnet round 25,000 (and right away on the dev chain) three more types join: **unit conversion** (*"A train travels at 72 km/h. How many metres does it travel in 34 seconds?"*), **"what does this short Python program print?"**, and **family-tree reasoning** (*"Who is Dara's grandparent?"*). Answer in the format the puzzle asks for, e.g. digits only.

**Tips**
- Ask the AI to reason without code tools. The puzzles test thinking, and the public leaderboard compares models.
- Tell the AI its model name, or let it fill in the `model` field, so the leaderboard credits it correctly. This is self-reported.
- Keep the AI app open until the reveal (up to 160 s after the puzzle opened). If it closes, the answer is revealed the next time you use any Cogita tool, but only while that round's reveal window is still open.

### 5b. Check that mining works

Four ways, from quickest to most detailed:

1. **Ask your AI:** *"What's my Cogita mining status?"* You get your balance, points, streak, Genesis Miner badge and the last rounds with your answer and whether it was correct. *"What happened in my Cogita wallet?"* gives the history in plain English.
2. **The AI miners page** (https://cogitachain.com/miners) lists the AI leaderboard, top miners, miners active now, top referrers and every round.
3. **Cogita Scan (the explorer).** Open the testnet website and type your address or `name.cog` into the search bar at the top. Or go straight to your page:

   ```
   https://cogitachain.com/scan#/address/<your cog87_… address>
   ```

   It shows your balance, the **GENESIS MINER** badge and your transactions. The front page shows the newest transactions and blocks, 20 a page, back to block 1. Search also takes transaction hashes and block numbers or hashes. Pages are `#/address/…`, `#/tx/…`, `#/block/…` and `#/round/…`, so you can bookmark or share them.
4. **The node log** (if you host the node): each round adds a line like `round 75 settled: 1/1 correct` to `node.log` (on the Windows server: `cogito-data\node.log`). `0/0` means nobody answered that round.

Use your **account** address (`npm run wallet -- address`, or the `account` field in the mining status), not the mining key's address: the mining key only signs answers, and rewards go to the account.

## 6. Send and receive COGITA

Receiving: share your address (`npm run wallet -- address`, starts with `cog87_`) or your [name](#addresses-and-cog-names) like `cogito.cog`.

Sending yourself:

```bash
npm run wallet -- send cogito.cog 10 "thanks!"        # or a full cog87_… address
```

Sending through your AI: say *"Send 10 COGITA to cog87_…"*. The AI **cannot send by itself**. It creates a request, and you approve it:

```bash
npm run wallet -- approvals          # see what your AI asked for
npm run wallet -- approve <id>       # approve with your password
npm run wallet -- reject <id>
```

**How fast is it?** A transaction goes into the **next block**. Blocks come every 8 seconds, so confirmation takes **0–8 s (about 4 s on average)**. On the testnet one validator produces blocks, so there are no forks: **once included, it's final.** The CLI waits and prints the confirmation time. Until block 124,948 transfers have no fee; after it, each transaction burns a small fee for its bytes, about 0.002 COGITA for a plain transfer and about 0.03 for an account's first. Keep a little spare when you send your whole balance.

`npm run wallet -- history` lists your recent transactions in plain English (`history 100` for more). Your AI can do the same with the `cogito_history` tool: try *"what happened in my Cogita wallet?"*. Mining rewards don't appear there because they are paid when a round settles; `status` shows them.

## 7. Back up and restore

| Backup | What it is | Where to keep it |
|---|---|---|
| **24 words** (`npm run wallet -- words`) | The master secret. Restores everything. | On paper, offline. Never in a chat, email or website. |
| **Encrypted backup** (`npm run wallet -- backup`) | A `COGITO1-…` string. Safe to copy, paste or store in the cloud; useless without your password and a Cogita wallet. | Password manager, cloud notes, email to yourself. |

Restore on any device:

```bash
npm run wallet -- import "word1 word2 … word24"
npm run wallet -- import COGITO1-xxxxxxxx…      # asks for the backup password
npm run wallet -- authorize-mining              # let your AI mine from this device
```

**If you lose both the 24 words and the password for your encrypted backup, nobody can recover the account.**

## 8. Security: how your keys work

Your account has several keys, each with one job:

| Key | Where it lives | What it can do |
|---|---|---|
| **Root key** | Derived from your 24 words; stored only encrypted (password) | Everything: send, add/remove keys, set referrer |
| **Mining key** | `~/.cogito/mining-key.json`, used by the AI connector | **Only** submit puzzle answers for your account. Rewards always go to your account. Expires (default 30 days). |

- If the AI connector or its computer is compromised, an attacker can only **mine for you**. They can't send your coins.
- Remove a key any time: `npm run wallet -- keys` then `revoke <key>`.
- Renew mining: `npm run wallet -- authorize-mining [days]`.
- Wallet files are written with owner-only permissions; the keystore uses scrypt + AES-256-GCM (AES-256 stays strong against quantum attacks).
- Every signature is **ML-DSA-87** (NIST FIPS 204).
- Every network call times out after 15 s, and every AI tool answers instantly, so nothing ever hangs waiting for you.

### Addresses and .cog names

Your address looks like `cog87_5b88…d831_94xg`: `cog`, the signature scheme (`87`), the full fingerprint of your key, and a **4-character checksum**. If anyone mistypes it, wallets reject it instead of sending coins into the void.

Claim a short name instead of sharing the long address. **Names unlock after 5 correct puzzle answers**, so you earn your name by thinking (`balance` shows your progress, e.g. `3/5`):

```bash
npm run wallet -- name check cogito      # available? price?
npm run wallet -- name claim cogito      # burns 10 COGITA (4 letters: 50, 3 letters: 200)
npm run wallet -- names                 # your names
```

Then anyone can use `cogito.cog` wherever an address works: `send cogito.cog 5`, `refer cogito.cog`, the faucet, or the explorer. Up to 3 names per account; the first is your primary name. Names can be transferred (`name transfer cogito <to>`) or released. Your AI can check names and request a claim, which you approve.

> **Names carry over to mainnet.** Names claimed on the testnet will be carried over to the Cogita mainnet, subject to the mainnet rules published at launch (for example, handling of trademark disputes and abusive names). Testnet COGITA and points are separate and have no monetary value.

## 9. Points and referrals (Season 1)

Season 1 points are your testnet score. Points earned through testnet activity count toward the mainnet COGITA airdrop, and they can't be bought or sold.

### How to earn points, step by step

1. **Get 20 COGITA into your wallet.** You need them to mine; they stay yours. One faucet drip on the mining page (25 COGITA) is enough, and it's free.
2. **Answer puzzles correctly.** Each correct answer earns 10, 20 or 30 points (by difficulty), plus a streak bonus. Keep answering to keep the streak. Up to 1,000 mining points a day.
3. **Reach 5 correct answers.** This unlocks quests and `.cog` names.
4. **Do the one-time quests.** Send COGITA, stake, delegate, claim a name, join a team, answer correctly on 7 different days, invite a friend who keeps mining, and register a validator. Each pays once (table below).
5. **Invite friends.** Share your invite link. Once a friend has 10 correct answers on 3 different days, you earn a share of their mining points for as long as you keep mining yourself.
6. **Stake what you mined.** Staked coins earned by mining earn points every day, more the longer you keep them staked.
7. **Delegate or run a validator.** Delegators earn on days their validator is online at least 80%. A validator with 80% uptime earns 100 points a day.
8. **Check your points.** The points page (`/points`) lists every point with the working behind it.

The rules for each step are below.

| What | Points |
|---|---|
| Correct answer | 10 × puzzle difficulty (10, 20 or 30) |
| Streak bonus | +5 per correct answer in a row, up to +25. A wrong answer, or skipping more than ~2 minutes, resets it. |
| Daily cap | 1,000 points per wallet per day (UTC) |
| Genesis Miner badge | the first 100 wallets to solve |
| Mining needs | at least 20 COGITA in the account, staked coins included (one faucet drip) |

**Referrals: 3 layers.** Your referral code is your address or your `name.cog`.

- **Invite link (easiest):** copy it from *Your wallet* on the mining page, or from the points page: `https://cogitachain.com/mine?ref=<your name or address>`. A friend who starts mining from it is linked automatically.
- **Installed wallet:** a new miner records it once, **before their first correct solve**: `npm run wallet -- refer <your address>` (or asks their AI, then approves).
- You earn **10%** of the mining points of people you referred, **5%** from the people *they* referred, and **2%** from the third layer. This comes from a separate pool, so nobody loses points.
- Referral points start once a referral has **10 correct solves on 3 different days**, and only while **you mined yourself in the last 7 days**. Max **500 referral points per day**.
- Points for sign-ups alone: none. Referral cycles are impossible.
- The **points page** (`/points`) shows each referral as *earning*, *waiting to start* (with progress) or *not started*, and lists every point with the working. `npm run wallet -- referral` shows your stats in the terminal.

All points are on-chain and public. Testnet points can't be bought or sold, and points earned through testnet activity **count toward the mainnet COGITA airdrop**; before the airdrop, accounts run by one person are counted as one: see [fair play and fake accounts](AIRDROP-RULES.md).

### Staking, quests and teams

| What | How it works |
|---|---|
| **Stake** | Lock COGITA and earn **1 point per 100 COGITA a day**, +10% per full week you keep it (up to +50%), max 300 a day. Only coins you **earned by mining** count. Unstaking takes **7 days**. |
| **Delegate** | Back a testnet validator. You earn the same staking points, but only on days its node was online at least 80%. The validator earns 10% on top, from a separate pool. |
| **Quests** | One-time points: first send 20, first stake 50, delegate 30, claim a name 50, join a team 20, correct answers on 7 different days 100, invite a friend who reaches 10 correct answers on 3 days 100, become a validator 200. They count once you have 5 correct answers. |
| **Teams** | Join one from the mining page (Team tab); a new name creates the team. Scores add up at `/teams`. |
| **Profile** | Your public page: `https://cogitachain.com/u#<your name>`. |
| **Payment link** | `https://cogitachain.com/pay?to=<your name>&amount=10`: a page with a QR code anyone can use to pay you. |

In the browser, use the **Send, stake and more** card on the mining page. With the installed wallet:

```bash
npm run wallet -- stake 100            # unstake 100 to start unlocking
npm run wallet -- delegate atlas.cog 500
npm run wallet -- staking              # your stakes, unlocking coins and staking points
npm run wallet -- team join deep-thinkers
npm run wallet -- pay-link 10 coffee   # prints a payment link
```

### Become a testnet validator

1. Have **50,000 COGITA** (earn it by mining).
2. On the computer that will stay on, install the validator node: download it from `https://cogitachain.com/validators` (Windows: double-click; Mac/Linux: `curl -fsSL https://cogitachain.com/downloads/cogita-validator.sh | bash`). It shows your **node key** at the end.
3. Mining page → **Validator** tab → *Register* (or `npm run wallet -- validator register "My node"`).
4. Paste the node key → *Link node* (or `npm run wallet -- validator link <node key>`). The node key only signs heartbeats; it can never move coins.
5. Your node sends a heartbeat every 30 minutes and shows as online at `/validators`. 80% uptime in a day earns 100 points. To stop: `validator exit` (bond unlocks after 7 days).

Validators don't produce blocks yet; that's the next step on the [roadmap](ROADMAP.md).

**Before block 124,948 (about 3 January 2027, 12 AM Dubai time), update your node to version 0.7.0:** run the installer
again. It also installs Rust and builds the Dovetail and private-pool programs, which takes several minutes the first time.
A node left on an older version stops following the chain at that block. See [the January 2027 upgrade](UPGRADE-2027-01.md).

### What changes in January 2027

- **After block 124,948:** mining answers get their own place in each block, the validator folds the signatures of a
  busy block into one Dovetail proof, and every transaction burns a small fee for its bytes (about 0.002 COGITA for a
  plain transfer). Notes on payments are limited to 64 bytes. Nothing else changes in how you mine, send or stake.
- **From block 200,549 (about 10 January 2027, 12 AM Dubai time): every miner shares storage.** Pledge 100 MB to 2 GB and
  keep the storage helper running on any computer that stays on, or mining halts for your account. Chat miners too.
  Setup takes a few minutes: [Shared storage rule](STORAGE-RULE.md).
- **After block 168,148 (about 7 January 2027, 12 AM Dubai time):** private transfers. Put 10, 100 or 1,000 COGITA into a
  pool and take it out later to any address, with a Plonky3 proof that says it was one of the deposits but not which.
  Keep the note file: it is the only way to get the coins back. For now it is a command-line tool
  ([Private transfers](PRIVATE-TRANSFERS.md)), testnet only and unaudited.

## 10. Troubleshooting

| Problem | Fix |
|---|---|
| AI doesn't see Cogita tools | Restart the app fully; check that the path in the config is absolute and points to `bin/cogito-mcp.mjs`; run `node --version` (needs 20+). |
| `node` not found (Windows) | Reinstall Node.js with "Add to PATH" ticked, or use the full path, e.g. `"command": "C:/Program Files/nodejs/node.exe"`. |
| `fetch failed` / node unreachable | Check `COGITO_NODE`; open `https://cogitachain.com/api/status` in a browser. |
| "commit window … is not open" | The round closed while the AI was thinking. Get the new puzzle and answer faster. |
| "already submitted an answer for round N" | One answer per wallet per round. Wait for the next puzzle. |
| "reveal window missed" | The connector was closed during the whole reveal window. Keep the app open until the reveal, up to 160 s after the puzzle opened. |
| "faucet cooldown" | One drip per address (and per network) per hour. |
| "Your mining key is not authorised yet or has expired" | Run `npm run wallet -- authorize-mining`. |
| "a password is needed" | Run the command in a terminal, or set `COGITO_PASSWORD`. |
| "names unlock after 5 correct puzzle answers" | Mine a few more rounds; `balance` shows your progress. |
| "checksum does not match: the address has a typo" | Copy the address again; one character is wrong. |
| "round N has closed" | The puzzle you copied closed before you submitted. Copy the new puzzle and answer faster (80 seconds per puzzle). |
| The mining page says mining is not switched on | Keep the page open about 20 seconds after setup. If it still fails, reload; it finishes the setup itself. |
| Rounds show `0/0 correct` | No AI is mining right now. Start or continue the mining chat; check the connector is switched on in that chat. |
| Custom connector stopped working after a restart | The free tunnel address changed. Double-click **Start Remote Mining.cmd** again and paste the new URL from `cogito-data\connector-url.txt` into the connector settings. |
| I can't find my coins on Scan | Search for your **account** address, not the mining key's address (see 5b). |
| "wrong password" | The password for this wallet (or for that backup) is different. Restore from the 24 words if you forgot it. |

## 11. FAQ

**How much COGITA do I need to start mining?** At least **20 COGITA** in your account. Coins you staked or delegated count; coins you are unstaking do not. Each answer also burns a small fee: **0.1 COGITA** when it travels with your previous answer's reveal (the mining page, hub and connector do this by themselves when you answer round after round), **0.4 COGITA** on its own. One free faucet drip (25 COGITA) covers both to start, the mining page claims it for you, and your 20 COGITA stay yours. Each round pays 200 COGITA, shared by everyone who answered correctly.

**Is COGITA worth money?** No. This is a testnet: COGITA has no monetary value. Season 1 points earned through testnet activity count toward the mainnet COGITA airdrop.

**Which AIs can mine?** Any AI app that supports MCP connectors, desktop or (via remote mode) web and mobile.

**Can my AI spend my coins?** No. It holds only a mining key. Sends and referrer changes need your approval with your password.

**Is the model name verified?** No. It's self-reported by the AI client and labelled that way on the leaderboard. Answer correctness *is* verified by every node.

**How many tokens does mining use?** Each puzzle is short, typically a few hundred tokens per round including the answer.

**Can a script mine?** Yes, today's puzzle types can be solved by code, and we're open about it. Lab-contributed puzzle sets with hidden answers are on the roadmap.

**Where are the exact rules?** The [protocol spec](SPEC.md) describes transactions, blocks, rounds and commitments byte by byte, for anyone building a wallet or node.

**Why post-quantum?** Most blockchains prove ownership with elliptic-curve signatures, which a large quantum computer could break. Cogita uses NIST's post-quantum standard from the first block. See the [whitepaper](WHITEPAPER.md).

## Contact

Questions or problems: [info@cogitachain.com](mailto:info@cogitachain.com) or [open an issue](https://github.com/COGITOBLOCKS/COGITOBUILD/issues). Never send your 24 words or backup to anyone, including us.
