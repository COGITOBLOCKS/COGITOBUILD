# 20. Wallet app with AI chat (web, Windows, Mac, browser extension, Android, iOS)

The wallet app is one web app, written once in `src/wallet-app/`, that runs in six places:

| Where | How to open it | Code |
|---|---|---|
| Web | `https://cogitachain.com/wallet` (served by every node) | `src/node/public/wallet.html`, `wallet.css`, `wallet.js` (built) |
| Windows | Desktop app (Tauri, WebView2), `Cogita-Wallet-Windows-Setup.exe` | `apps/desktop/` + `apps/desktop/windows/` |
| Mac | Desktop app (Tauri, WebKit), `Cogita-Wallet-Mac.dmg` | `apps/desktop/` + `apps/desktop/mac/` |
| Browser extension | Chrome, Edge, Brave side panel; Firefox sidebar; `Cogita-Wallet-Chrome-Extension.zip` | `apps/extension/` |
| Android | App (WebView) | `apps/android/` |
| iPhone and iPad | App (WKWebView) | `apps/ios/` |

It does everything the `/mine` page and the CLI wallet do (send, receive, payment requests with QR
codes, staking, delegation, unstaking, `.cog` names, teams, referrals, validator actions, key
management, the faucet, mining) and adds an **AI chat** that can do the same things in plain
language, plus **automatic mining** with the AI key you add.

`/mine` keeps working as before. The two pages are separate and don't share storage.

## Two ways to use an AI

1. **AI chat inside the wallet.** In Settings, pick a provider (OpenAI, Anthropic, Google Gemini,
   OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama on your own computer, or any OpenAI-compatible
   server), paste your API key and load the model list. The Chat tab then answers questions and
   prepares actions, and "Mine automatically" sends each puzzle to that AI and submits its answer.
2. **Connect the wallet to an AI app you already use.** The Connect tab gives the hosted connector
   address (`/mcp/hub/<token>`), the mining link (`/m/<token>`) and a prompt for AIs that can browse.
   Those AIs can mine, check balances and names, make payment links, and **ask** for a payment,
   stake, name purchase or team change. Each request appears in the wallet as a card to confirm.

## Safety design

The rule: **the AI can propose, only the person's tap can sign.**

| Risk | What the app does |
|---|---|
| Keys on a server | The 24 words never leave the device. The root key is derived in memory after unlocking and dropped on lock. |
| Stolen device storage | The entropy, the AI API key and the hub token are stored only encrypted: scrypt (N = 2^16, r = 8, p = 1) from the password, then AES-256-GCM (`vault.ts`). Nothing secret is stored in plain text (a test checks this). |
| AI moves money | Every action that signs with the root key or spends COGITA is a **plan** (`actions.ts`). The chat (`agent.ts`) and connected AI apps can only create plans. A plan is frozen, shows the full checksummed address, the amount, fees or prices, and warnings, and expires after 10 minutes. |
| Fake approval | The Confirm button signs only on a real tap: `Approvals.take` refuses any event that isn't `event.isTrusted`, so a script or AI text can't press it. Each plan is taken once. |
| Prompt injection in chain data | Tool results are labelled as data from the node, and AI text is rendered with `textContent` only, never as HTML, so it can't draw a fake button or link. The system prompt tells the AI never to ask for recovery words or passwords, and the chat input blocks pasted recovery words. |
| AI key leak | The key is sent only to the provider's base URL that the person chose (https, or http on localhost for Ollama), in a header, never in a URL. It is never sent to the Cogita node. |
| Mining key | Mining uses the hub's **mining-only** key, authorised by a root-signed `key_add` for 30 days and renewed a week before it ends. It can commit and reveal answers but can never move coins, stake or buy names (consensus rule). |
| Connected AI apps | They get the hub token, never a key. `cogito_request_*` tools only queue a request (`Hub.request`, at most 10 waiting, expiring after 30 minutes). The wallet polls `/api/hub/requests`, re-checks the request with the same code as the chat, and shows it on the confirm sheet. The result is reported back with `/api/hub/requests/decide`. |
| Left unlocked | Auto-lock after 5 to 240 minutes without a tap (default 30). Locking stops the automatic miner and clears waiting cards. |
| Phones | Android blocks screenshots (`FLAG_SECURE`) and excludes the wallet from cloud backup. iOS keeps the wallet in its own origin (`cogita://wallet/`) and clears copied text after 2 minutes. |

Actions that need a confirmation tap: send, stake, unstake, delegate, undelegate, claim, transfer or
release a name, join or leave a team, set a referrer, register or exit a validator, link a validator
node, remove a key, and start automatic mining. Read-only tools (balance, history, receive QR, payment
request QR, name check, account lookup, validators, teams, mining status, the current puzzle) and
small safe actions (submit a mining answer with the mining-only key, the free faucet, stop mining) run
without one.

```mermaid
sequenceDiagram
  participant P as Person
  participant W as Wallet app
  participant A as AI (chat or connected app)
  participant N as Cogita node
  P->>A: "send 5 to cogito.cog"
  A->>W: send {to, amount} (tool call or hub request)
  W->>N: resolve name, read balance
  W->>P: confirmation card (full address, amount)
  P->>W: taps Confirm (trusted event)
  W->>N: transaction signed with the root key on the device
  W->>A: "confirmed, tx …" (note to the chat or hub decision)
```

## Code map

| File | What it does |
|---|---|
| `src/wallet-app/vault.ts` | Password vault (scrypt + AES-GCM with Web Crypto); encrypted backups compatible with the CLI (`COGITO1-…`) |
| `src/wallet-app/store.ts` | What is saved on the device (`cogita.wallet.v1`), and a check that nothing is in plain text |
| `src/wallet-app/node-api.ts` | Node client: reads, signs and submits transactions with the root key |
| `src/wallet-app/actions.ts` | Every wallet action as a tool (read, auto or confirm); plans and `Approvals` |
| `src/wallet-app/llm.ts` | AI providers: Anthropic, OpenAI-compatible and Gemini request formats, model lists |
| `src/wallet-app/agent.ts` | The chat loop: tool calls, plans to `onPlan`, notes about confirmations |
| `src/wallet-app/miner.ts` | Automatic mining through the hub with the person's AI |
| `src/wallet-app/main.ts` | The screens |
| `src/node/hub.ts`, `hub-mcp.ts` | Hub approval requests and the connector's `cogito_request_*`, `cogito_approval_status`, `cogito_check_name`, `cogito_payment_link` tools |
| `scripts/build-wallet-apps.mjs` | Copies the built wallet into the extension and the app projects |
| `apps/desktop/src-tauri/src/main.rs` | The desktop window and its link rules (other sites open in the default browser) |
| `.github/workflows/wallet-release.yml`, `scripts/wallet-release-notes.mjs` | Build the Windows, Mac and extension downloads and publish them as a GitHub Release with checksums |

## Building

```bash
npm ci
npm run build:web     # src/node/public/wallet.js (committed, like mine.js)
npm run build:apps    # also writes dist/extension and the apps' www folders (not committed)
```

Then see `apps/desktop/README.md` (with `windows/` and `mac/`), `apps/extension/README.md`,
`apps/android/README.md` and `apps/ios/README.md`. The Android and iOS projects need Android Studio
(SDK 35) or Xcode 15 with XcodeGen; they are not built in CI yet.

## Downloads for Windows and Mac

The desktop app is a [Tauri](https://tauri.app) app: a small Rust program that shows the bundled
wallet in the system's web view. The page runs at `tauri://localhost` (Mac) or
`https://tauri.localhost` (Windows); `main.ts` recognises both (`IS_DESKTOP`) and treats them as an
app, so the node address comes from Settings, not from the page's origin.

- **No access to the computer:** the page gets no Tauri commands or plugins (there is no
  `capabilities` folder, and `withGlobalTauri` is off), and `tauri.conf.json` sets a Content Security
  Policy that allows only the app's own scripts.
- **Links:** `on_navigation` keeps only the app's own pages inside the window. `https:` and `mailto:`
  links open in the default browser; anything else is dropped. Rust tests cover both rules.
- **Windows:** an NSIS installer for the current user (no admin rights), WebView2 downloaded only if
  missing. Settings in `apps/desktop/windows/tauri.windows.conf.json`.
- **Mac:** one universal app for Apple silicon and Intel, hardened runtime, ad-hoc signed so it runs on
  Apple silicon without a certificate. Settings in `apps/desktop/mac/tauri.macos.conf.json`.

`.github/workflows/wallet-release.yml` builds the Windows installer on `windows-latest`, the Mac app on
`macos-latest` and the extension zip on `ubuntu-latest`. Pull requests only build and test. A push to
`main` that changes the wallet publishes the release `wallet-v<version>` (version from the root
`package.json`) with `SHA256SUMS.txt`, and marks it latest, so these links always serve the newest:

```
https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Windows-Setup.exe
https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Mac.dmg
https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/Cogita-Wallet-Chrome-Extension.zip
```

Until the owner adds signing certificates (see the two READMEs), Windows shows a SmartScreen warning
and macOS asks the user to choose **Open Anyway** once.

## Publishing (needs the owner's accounts)

| Store | Account needed |
|---|---|
| Windows code signing | An OV or EV code-signing certificate for the organisation (yearly fee), then the `WINDOWS_CERTIFICATE*` repository secrets |
| Mac signing and notarization | Apple Developer Program membership (yearly fee) and a Developer ID Application certificate, then the `APPLE_*` repository secrets |
| Chrome Web Store | Chrome Web Store developer account (one-time fee) |
| Microsoft Edge Add-ons | Microsoft Partner Center account |
| Firefox Add-ons | addons.mozilla.org account |
| Google Play | Play Console developer account (one-time fee, identity check) and an upload key |
| Apple App Store | Apple Developer Program membership (yearly fee, D-U-N-S number for an organisation) |

Each store asks for the privacy policy (`https://cogitachain.com/privacy`), screenshots, a data
safety or app privacy form, and a note that this is a testnet wallet whose coins have no value.

## Tests

`test/wallet-app.test.ts` covers the vault and its CLI compatibility, storage leaks, plans and
`Approvals`, the chat proposing without signing, provider request formats, the miner's answer
parsing and hub requests. `test/wallet-e2e.test.ts` runs the real node on the fast devnet: an MCP
client asks for a payment through the hosted connector, nothing moves until the wallet confirms,
then the transfer lands. `test/wallet-downloads.test.ts` checks that the release workflow, the
website, the classic pages and the `/wallet` page all use the same download file names, that the
desktop app exposes nothing to the page and has a strict CSP, and that the Windows and Mac settings
stay separate. `cargo test` in `apps/desktop/src-tauri` checks the link rules.
