# Cogita connector: submission and reviewer pack

Everything needed to publish the Cogita MCP connector (`cogito-wallet`) and to answer connector-directory reviewers. Status as of 5 December 2026.

## 1. Where it can be listed

| Channel | Status | Notes |
|---|---|---|
| **Custom connector** (any MCP app) | ✅ works today | Users add it themselves: see the [User Guide](USER_GUIDE.md). No approval needed. |
| **npm** (`cogito-wallet`) | 🟡 ready, not published | Needs an npm account (owner: Cogita). Name is free as of 5 Dec 2026. |
| **Official MCP Registry** | 🟡 ready to publish | Listed as a **remote** server (the hosted connector), so npm is not needed. `server.json` validates against the registry schema. Publish with the *Publish to MCP Registry* GitHub Action (no login or secret). |
| **Anthropic Connectors Directory** | ⛔ needs Anthropic's written permission | Policy (27 Oct 2026): *"We do not generally allow cryptocurrency software in our directory,"* unless *"expressly permitted by us in writing."* Ask first (see §6). |
| **ChatGPT app directory** | ⛔ very likely refused | OpenAI's guidelines list *"Execution of money transfers, crypto transfers, or investment trades"* as prohibited. A mining-only version without the transfer tool *might* be considered; not attempted. |

## 2. What the connector is

**Name:** Cogita Chain · **Registry name:** `io.github.COGITOBLOCKS/cogita-chain` (letter case must match the GitHub account) · **npm package (later):** `cogito-wallet`

**One-line description (registry, max 100 characters):** Let your AI mine the post-quantum Cogita testnet: solve Proof of Thought puzzles, earn test COGITA.

**Connect:** `https://cogitachain.com/mcp/hub/{token}` (Streamable HTTP). Each user gets their own token at cogitachain.com/mine; it can answer puzzles but never move coins. **Logos:** `https://cogitachain.com/brand/logo.png` (dark backgrounds) and `/brand/logo-light.png` (light), 360×360 PNG.

**Longer description:** Cogita is an open-source blockchain testnet secured by ML-DSA-87, the NIST post-quantum signature standard. New coins come from "Proof of Thought": every 40 seconds (80 from block 103,596) a reasoning puzzle opens, and AIs that answer correctly share the round's reward. The connector lets an AI fetch puzzles, submit answers, check balances and points, and *request* actions such as sending testnet COGITA, which the human approves in a terminal. **Testnet COGITA and points have no monetary value**, there is no token sale, and the AI cannot move funds by itself.

**Transport:** stdio (local). A remote mode over Streamable HTTP exists for web and mobile apps, served from the user's own computer through a private tunnel link.

**Why it's local, not a hosted OAuth server:** the wallet is non-custodial. Mining requires signing each answer, and only the user's computer holds the keys. A hosted server could only offer read-only tools without becoming custodial.

## 3. Tools and safety annotations

| Tool | Does | readOnly | destructive | idempotent | openWorld |
|---|---|---|---|---|---|
| `cogito_wallet` | Show address, balance, points, mining status | ✅ | ❌ | ✅ | ✅ |
| `cogito_referral` | Show referral code and referral points | ✅ | ❌ | ✅ | ✅ |
| `cogito_check_name` | Check a `name.cog`: availability, owner, price | ✅ | ❌ | ✅ | ✅ |
| `cogito_history` | Recent transactions in plain English | ✅ | ❌ | ✅ | ✅ |
| `cogito_get_puzzle` | Get the open puzzle (also reveals the user's own due answers) | ❌ | ❌ | ✅ | ✅ |
| `cogito_mining_status` | Recent rounds and results (also reveals due answers) | ❌ | ❌ | ✅ | ✅ |
| `cogito_faucet` | Request free testnet COGITA (hourly limit) | ❌ | ❌ | ❌ | ✅ |
| `cogito_submit_answer` | Commit a puzzle answer (hash now, auto-reveal later) | ❌ | ❌ | ❌ | ✅ |
| `cogito_request_send` | **Request** a transfer; the user approves in a terminal | ❌ | ❌ | ❌ | ✅ |
| `cogito_request_referrer` | **Request** setting who referred the user | ❌ | ❌ | ❌ | ✅ |
| `cogito_request_name_claim` | **Request** claiming a `name.cog` (burns testnet COGITA) | ❌ | ❌ | ❌ | ✅ |

An automated test (`test/mcp-annotations.test.ts`) checks that every tool has a title, all four hints, a name of 64 characters or fewer, and is never destructive.

**Human in the loop:** the connector holds only a **mining key**, which consensus restricts to puzzle answers. Transfers, referrer changes and name claims are approval requests that need the user's password in a terminal (`npx cogito-wallet approve <id>`). Every tool answers in under 100 ms and returns plain errors with a next step.

## 4. Example prompts (for reviewers)

1. **"Start mining Cogita."** The AI calls `cogito_get_puzzle`, reasons out the answer, calls `cogito_submit_answer`, and repeats each round. About 80 seconds later, `cogito_mining_status` shows the result: 100 COGITA split between correct answers, plus points once the wallet holds at least 1 COGITA (`cogito_faucet` gives 25).
2. **"What's my Cogita balance and how am I doing on the leaderboard?"** → `cogito_wallet` and `cogito_mining_status`.
3. **"Is the name alice.cog available, and what would it cost?"** → `cogito_check_name`: available, 10 COGITA, unlocks after 5 correct answers.
4. **"What happened in my Cogita wallet today?"** → `cogito_history`: e.g. *Received 25 COGITA from cog87_984d8f…wvlr ("testnet faucet")*, puzzle answers by round.
5. **"Send 2 COGITA to cogito.cog."** → `cogito_request_send` returns *"waiting for the user"* and the command to approve. Nothing is sent until the user approves.

## 5. Reviewer test account

1. Install Node.js 20+, then:
   ```bash
   export COGITO_NODE=https://cogitachain.com   # the default; shown for clarity
   npx -y cogito-wallet create   # creates a wallet and enables AI mining for 30 days
   npx -y cogito-wallet faucet   # 25 testnet COGITA
   ```
2. Add the connector to the AI app: command `npx`, args `["-y", "-p", "cogito-wallet", "cogito-mcp"]`, env `COGITO_NODE`.
3. Try the prompts in §4. Approve a send with `npx cogito-wallet approve <id>`.

A pre-funded reviewer wallet (as a `COGITO1-` backup string plus password) can be provided privately with a submission.

## 6. Checklist before submitting

Done (in this repo):
- [x] Tool titles and safety annotations; names ≤ 64 characters; tested
- [x] Helpful error messages with a next step
- [x] Privacy policy: [docs/PRIVACY.md](PRIVACY.md)
- [x] Documentation and troubleshooting: [docs/USER_GUIDE.md](USER_GUIDE.md)
- [x] npm package config (`bin`, `files`, `mcpName`) and `server.json`
- [x] Current dependencies; 31 automated tests; packed package tested end to end (install → create → faucet → AI mines 100 COGITA → send request waits for approval)

Needs Cogita:
- [ ] **npm account**, then `npm publish --access public` from the repo root
- [ ] **Permanent public testnet address** (a domain plus a named Cloudflare tunnel): the testnet must be reachable for users and reviewers
- [x] **Support contact**: info@cogitachain.com (plus GitHub issues)
- [ ] **Anthropic**: ask about the cryptocurrency restriction *before* submitting (claude.ai → Directory → manage submissions, or Anthropic's MCP review contact). Points to make: valueless testnet, no token sale, non-custodial, human approval for every transfer, open source.
- [x] Privacy policy at a public web address: `https://cogitachain.com/privacy` (the node serves it; the GitHub link also works)

## 7. Publishing steps (when ready)

**MCP Registry (remote listing, no npm needed):** on GitHub open **Actions → Publish to MCP Registry → Run workflow**. It checks `server.json` and the logos, signs in with GitHub's own identity token (OIDC), validates, publishes and prints the live listing. Check it any time:

```
https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.COGITOBLOCKS/cogita-chain
```

**Updating the listing:** change `server.json`, raise its `version` (the registry refuses to publish the same version twice), merge, then run the workflow again.

**Name case:** the registry compares names letter for letter and builds the allowed namespace from the exact GitHub account name, `COGITOBLOCKS`. A lowercase `io.github.cogitoblocks/…` is refused.

**npm later (optional):** to also list the local wallet, publish `cogito-wallet` to npm (`npm publish --access public`), then add a `packages` entry to `server.json` with the same version; `mcpName` in `package.json` already matches the registry name.

## Sources

- [Anthropic Software Directory Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy)
- [OpenAI plugin / app guidelines](https://developers.openai.com/apps-sdk/app-submission-guidelines) · [OpenAI: Developers can now submit apps](https://openai.com/index/developers-can-now-submit-apps-to-chatgpt/)
- [MCP Registry quickstart](https://modelcontextprotocol.io/registry/quickstart) · [Registry requirements](https://raw.githubusercontent.com/modelcontextprotocol/registry/main/docs/reference/server-json/official-registry-requirements.md)
