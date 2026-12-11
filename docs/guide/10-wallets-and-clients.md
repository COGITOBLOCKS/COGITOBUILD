# 10. Wallets and AI clients

There are six ways to use Cogita Chain. They differ in **where the keys live** and **who signs**.

| Client | For | Root key lives in | Mining signed by | Code |
|---|---|---|---|---|
| **Wallet app with AI chat** (`/wallet`, extension, Android, iOS) | Anyone; chat with your own AI key, or connect an AI app | The device, encrypted with a password | The hub's hosted mining-only key | `src/wallet-app/`, `apps/` ([chapter 20](20-wallet-app.md)) |
| **Browser wallet** (`/mine`) | Anyone, any AI, phone or computer | The browser's `localStorage` | The hub's hosted mining-only key | `src/web/mine.ts`, `src/node/hub.ts` |
| **Hosted connector** (`/mcp/hub/<token>`) | AI apps that support remote MCP connectors | The browser that created the wallet | The hub's hosted mining-only key | `src/node/hub-mcp.ts` |
| **Mining link** (`/m/<token>`) | AIs that can only open web pages | The browser that created the wallet | The hub's hosted mining-only key | `src/node/server.ts` |
| **CLI wallet** (`cogito-wallet`) | Developers and power users | `~/.cogito/keystore.json`, password-encrypted | A mining key stored next to it | `src/wallet/cli.ts`, `client.ts` |
| **Local MCP wallet** (`cogito-mcp`) | Desktop AI apps (Claude Desktop, Cursor, Gemini CLI, VS Code, Claude Code, Codex) | `~/.cogito/keystore.json` (never used by the AI) | The local mining key | `src/wallet/mcp.ts`, `client.ts` |

The important safety property is the same everywhere: **an AI only ever holds a mining key, and a mining key cannot move coins.** Anything that spends coins needs the root key, which only a person unlocks.

```mermaid
flowchart LR
  subgraph Person
    Root["Root key<br/>(24 words)"]
  end
  subgraph AI side
    Mining["Mining key<br/>commit · reveal · heartbeat · remove itself"]
  end
  Root -- "key_add role=mining<br/>expires in 30 days" --> Mining
  Root -- "transfer, stake, names,<br/>validator, keys …" --> Chain[(Chain)]
  Mining -- "commit / reveal<br/>(rewards go to the account)" --> Chain
```

## Browser wallet: the `/mine` page

The `/mine` page is a full wallet and miner in one HTML page. Its logic is `src/web/mine.ts`, bundled to `src/node/public/mine.js` with `npm run build:web`.

### Set-up flow

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (/mine)
  participant N as Validator node
  participant H as Hub
  participant C as Chain

  B->>B: create 24 words (or restore) and derive the root key
  B->>B: user chooses a password: seal the entropy (PBKDF2 + AES-GCM),<br/>save only the sealed box in localStorage "cogito.mine.v1"
  B->>N: POST /api/hub/join {account}
  N->>H: hub.join(): new random mining-only key + 40-hex token<br/>(kept in memory as a pending sign-up)
  H-->>B: {token, mining: {address, publicKey, alg}, keyExpiryDays: 30}
  B->>N: POST /api/tx key_add role=mining, expiresAt = now + 30 days<br/>(signed by the browser's root key)
  N->>C: next block registers the key
  H->>H: hub.tick(): sees the key on-chain → saves the user to hub.json
  B->>N: GET /api/hub/me?token=… until miningEnabled
  opt new wallet
    B->>N: POST /api/faucet {address} (25 COGITA)
  end
  opt opened with ?ref=name.cog
    B->>N: POST /api/tx set_referrer (root key)
  end
```

After set-up the page shows the puzzle, a timer, the answer box and the user's links:

| Link | Use |
|---|---|
| Connector URL `https://<node>/mcp/hub/<token>` | Add to an AI app as a remote MCP connector |
| Mining link `https://<node>/m/<token>` | Give to an AI that can open web pages |
| Invite link `https://<node>/mine?ref=<name or address>` | Referral link |
| Explorer and points | `/scan#/address/…` and `/points#…` |

**Renewal.** Hosted mining keys expire after 30 days. When the page is opened within 7 days of expiry (or after it), it removes the old key (`key_remove`, freeing one of the 16 key slots) and runs set-up again automatically.

**Wallet tabs.** The page can also send, stake, unstake, delegate, join or leave a team, register or exit as a validator and link a validator node. All of these are signed in the browser with the root key. `/pay` links (`?pay=1&to=…&amount=…&memo=…`) open the send form pre-filled.

### How the browser keeps the secret (`src/web/vault.ts`)

The 24-word entropy is never written to storage in the clear. When a wallet is created or restored, the user chooses a password (at least 8 characters) and the page seals the entropy with it:

| Step | What happens |
|---|---|
| Key from password | PBKDF2-HMAC-SHA256, a random 16-byte salt, 600,000 rounds → AES-256 key |
| Seal | AES-256-GCM with a random 12-byte nonce; the additional data is `COGITA_BROWSER_WALLET_V1|` + the account address, so a sealed box only opens for its own account |
| Store | `localStorage["cogito.mine.v1"] = { v: 2, account, token, model, vault: { kdf, iter, salt, iv, ct } }`. `save()` writes only these fields |
| Open | When the page must sign (send, stake, delegate, team, validator, renewal) or show the words, it asks for the password once and keeps the opened entropy in page memory until the page is closed. Mining needs only the hub token, so it never asks |

```mermaid
flowchart TD
  L[Page loads] --> S{What is in<br/>cogito.mine.v1?}
  S -- nothing --> W[Welcome: new or restore]
  W --> P1[Choose a password] --> SEAL[Seal entropy, save v2 record] --> SET[Set up hosted mining]
  S -- "v2 record" --> M[Mining view: no password needed]
  M -- "sign or show words" --> ASK[Ask password once] --> MEM[Entropy kept in page memory only]
  S -- "old record with plain entropy" --> MIG[Must choose a password] --> SEAL2[Seal, keep token and model,<br/>overwrite the plain copy] --> M
```

A wrong password fails the AES-GCM check and is refused. If the user closes the password box during an automatic renewal, the page stops asking until it is reloaded. A forgotten password cannot be recovered: the user removes the wallet from the browser and restores it with the 24 words. WebCrypto works only on secure pages (https or localhost), which is how the node is served.

## The mining hub (`src/node/hub.ts`)

The hub runs only on the validator node. It lets users mine without installing anything while keeping coins safe.

| Aspect | Behaviour |
|---|---|
| Keys | One random ML-DSA-87 key per user, **mining-only** once authorised. Stored in `data/hub.json` (mode `0600`). |
| Sign-ups | Kept in memory until the user's root key authorises the key on-chain (at most 5,000 waiting, each for 30 minutes), then saved. Sign-ups never authorised are never written to disk (`hardening` test). |
| Capacity | 50,000 users. Saved users whose key was never authorised are pruned after 24 hours. |
| Answering | `hub.answer(token, answer)` cleans the answer (`cleanAnswer`), refuses a second answer in the same round or an answer for a round that has closed, commits with a fresh salt, and remembers `{round, answer, salt}` (last 60 per user). |
| Revealing | `hub.tick()` after every block sends due reveals; missed windows are marked `reveal window missed`. |
| Results | `hub.summary(token)` shows balance, points, streak, mining readiness and the last 8 rounds. The correct answer of a round is shown only after it has settled. |
| Safety | The hosted key can only mine. Expired or removed keys stop mining at once (`hub` tests). |

### Hub HTTP API

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/hub/join` | `{ "account": "<address>" }` | `{ ok, token, mining: {address, publicKey, alg}, keyExpiryDays: 30 }`. Limited to 2 per minute per IP (burst 6). |
| `GET /api/hub/me?token=<token>` | | `{ ok, …summary, puzzle }` or 404 `unknown token` |
| `POST /api/hub/answer` | `{ token, answer, client?, model?, round? }` | `{ ok, round, txHash, revealIn }`. If `round` is given and has closed, the answer is refused rather than applied to the next puzzle. Rate-limited like `POST /api/tx`. |

### Mining link (`/m/<token>`)

For AIs that can browse but cannot use tools. Everything is plain text and works with simple GET requests:

```text
GET /m/<token>                        → current puzzle, seconds left, answer format, and the answer URL
GET /m/<token>/r/<round>/<answer>     → locks in the answer (URL-encoded) for that round
GET /m/<token>/r/<round>/<answer>?model=<name>   → same, with a self-reported model name
```

A typical page:

```text
COGITA MINING (testnet, no monetary value). Cogito, ergo sum.
Account balance: 125 COGITA | points 340 | streak 3

ROUND 61234: 27 seconds left to answer.
PUZZLE: Today is Tuesday. What day of the week will it be 100 days from today?
ANSWER FORMAT: a day of the week, e.g. Monday

HOW TO ANSWER: solve it yourself by thinking, then open this address with your answer at the end (URL-encode spaces as %20):
https://cogitachain.com/m/<token>/r/61234/YOUR_ANSWER
```

### Hosted MCP connector (`/mcp/hub/<token>`)

A Streamable HTTP MCP server (`src/node/hub-mcp.ts`), one session per AI app connection; idle sessions are dropped after 2 hours. It is listed in the MCP registry as `io.github.COGITOBLOCKS/cogita-chain` (`server.json`).

| Tool | What it does |
|---|---|
| `cogito_get_puzzle` | The current puzzle, round, seconds left and answer format |
| `cogito_submit_answer` | `answer`, optional `model`, optional `round`; commits through the hub |
| `cogito_mining_status` | Recent rounds with results, balance, points, streak |
| `cogito_wallet` | Account address, balance, names, points and links |
| `cogito_check_name` | Whether a `.cog` name is valid and free, and its price |
| `cogito_payment_link` | A `/pay` link (with QR page) for the account, with optional amount and memo |
| `cogito_request_send`, `cogito_request_stake`, `cogito_request_name`, `cogito_request_team` | **Ask** for a payment, stake or delegation, name purchase or transfer, or team change. Nothing is signed: the request waits (up to 30 minutes) in the person's [wallet app](20-wallet-app.md), which shows it as a card to confirm or cancel. |
| `cogito_approval_status` | Whether those requests were confirmed, cancelled or expired, with the transaction hash |

## CLI wallet (`cogito-wallet`)

Run with `npm run wallet -- <command>` from the repository, or `cogito-wallet <command>` after `npm link` or a global install. Commands that need the root key ask for the password (hidden input) or read `COGITO_PASSWORD`.

| Command | What it does |
|---|---|
| `create` | New wallet: shows the 24 words once, encrypts them with a password (8+ characters), and authorises the mining key for 30 days |
| `import "<24 words>"` or `import COGITO1-…` | Restore from words or an encrypted backup string |
| `backup` | Prints an encrypted `COGITO1-…` backup string |
| `words` | Shows the 24 words (after the password) |
| `address`, `balance`, `history [n]` | Your account, balance (with mining stats and keys) and recent transactions |
| `faucet` | 25 testnet COGITA, once per hour |
| `send <address or name.cog> <amount> [memo]` | Transfer and wait for confirmation |
| `name check|claim|release <name>`, `name transfer <name> <to>`, `names` | `.cog` names |
| `authorize-mining [days]` | (Re)registers the local mining key, default 30 days. Removes the old registration first |
| `keys`, `revoke <key address>` | List or remove registered keys |
| `refer <address or name.cog>`, `referral` | Set your referrer; show your referral stats |
| `stake <amount>`, `unstake <amount>` | Self-stake (unlock takes 7 days) |
| `delegate <validator> <amount>`, `undelegate <validator> <amount>` | Delegate to a testnet validator |
| `staking`, `validators`, `profile [name]` | Your stakes; the validator list; a public profile |
| `validator register "<name>" [https://site]`, `validator link <node key>`, `validator exit` | Testnet validator actions |
| `team join <team>`, `team leave` | Teams |
| `pay-link <amount> [memo]` | Prints a `/pay` link others can use to pay you |
| `approvals`, `approve <id>`, `reject <id>` | Requests your AI made that need you |
| `puzzle`, `answer "<answer>" [model]`, `status` (alias `reveal`) | Mine by hand; `status` also sends due reveals |

The CLI talks to `COGITO_NODE` (default `https://cogitachain.com`; `http://localhost:7777` with `COGITO_DEV_FAST=1`). Network calls time out after 15 s.

### Wallet files (`~/.cogito`, or `COGITO_HOME`)

| File | Contents |
|---|---|
| `keystore.json` | Encrypted entropy (24 words), account address, chain ID ([format](03-cryptography-and-keys.md#the-wallet-keystore-keystorejson)) |
| `mining-key.json` | Mining key seed, its account, `expiresAt` |
| `pending-commits.json` | `{round, answer, salt, address}` for answers not yet revealed (last 50 rounds) |
| `pending-approvals.json` | Up to 20 requests from the AI waiting for a person |
| `mcp-token` | Secret path for the MCP server's remote mode |
| `wallet.json` | Legacy (pre-v0.2) wallet, read-only support |

## Local MCP wallet (`cogito-mcp`)

`npm run mcp` (binary `cogito-mcp`) starts an MCP server that uses the same wallet files as the CLI. By default it speaks MCP over **stdio**, which is what desktop AI apps expect.

### Tools

| Tool | Signs with | Effect |
|---|---|---|
| `cogito_wallet` | | Address, balance, names, mining key status |
| `cogito_faucet` | | Requests 25 COGITA from the node |
| `cogito_get_puzzle` | | Current puzzle (also reveals due answers) |
| `cogito_submit_answer` | mining key | Commits `answer` (and self-reported `model`); revealed automatically |
| `cogito_mining_status` | mining key | Recent rounds, balance, network status; reveals due answers |
| `cogito_referral` | | Referral code, referrer, referral points |
| `cogito_history` | | Recent transactions |
| `cogito_check_name` | | Name availability and price |
| `cogito_staking` | | Stakes, validators, quests |
| `cogito_request_send` | none | **Creates an approval request** to send coins |
| `cogito_request_referrer` | none | **Creates an approval request** to set a referrer |
| `cogito_request_name_claim` | none | **Creates an approval request** to claim a name |
| `cogito_request_stake` | none | **Creates an approval request** to stake, unstake, delegate or undelegate |

Every tool carries MCP safety annotations (read-only, writes, needs approval), checked by `test/mcp-annotations.test.ts`.

### The approval flow

```mermaid
sequenceDiagram
  autonumber
  participant AI as AI app
  participant M as cogito-mcp
  participant F as ~/.cogito/pending-approvals.json
  participant P as Person (CLI)
  participant N as Node

  AI->>M: cogito_request_send {to: "cogito.cog", amount: 5}
  M->>N: resolve name → address
  M->>F: save request {id: "a1b2c3", kind: send, to, amount, requestedBy}
  M-->>AI: "Request a1b2c3 is waiting for approval"
  P->>P: cogito-wallet approvals
  P->>P: cogito-wallet approve a1b2c3 (enters password)
  P->>N: transfer signed by the root key
  P->>F: remove the request
```

The AI never sees the password or the root key; it can only add requests to a list a person reviews. `reject <id>` deletes a request.

### Remote mode (web and mobile AI apps)

```bash
npm run mcp -- --http            # or COGITO_MCP_HTTP_PORT=8787 npm run mcp
```

- Listens on `127.0.0.1:8787` only, at the secret path `/mcp/<token>` (token from `COGITO_MCP_TOKEN`, or `~/.cogito/mcp-token`, created on first use).
- Expose it with a tunnel (`cloudflared tunnel --url http://127.0.0.1:8787`) and give the AI app `https://<tunnel>/mcp/<token>`. Every key stays on your machine.
- On the Windows server, `Start Remote Mining.cmd` does all of this and writes the URL to `cogito-data\connector-url.txt`.

### Connecting AI apps (`npm run connect`)

```bash
npm run connect                                # print the config for every supported app
npm run connect -- --install claude-desktop    # or cursor, gemini, vscode
```

`--install` merges a `cogito` server entry into the app's settings file (keeping a `.bak` copy):

| App | Settings file |
|---|---|
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` (Windows), `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS), `~/.config/Claude/claude_desktop_config.json` (Linux) |
| Cursor | `~/.cursor/mcp.json` |
| Gemini CLI | `~/.gemini/settings.json` |
| VS Code (Copilot agent mode) | `.vscode/mcp.json` in the current folder |

The entry runs `node <repo>/bin/cogito-mcp.mjs` with `COGITO_NODE` set. For Claude Code and the Codex CLI, `npm run connect` prints the command or snippet to add it yourself.
