# Cogita Chain privacy policy

*Effective 11 December 2026. Applies to the browser mining page (`/mine`) and the hosted connector, the Cogita Chain wallet and MCP connector (`cogito-wallet`), the Cogita Chain testnet node software, and the public testnet node run by the Cogita Chain project.*

Cogita Chain is an experimental, open-source **testnet**. Testnet COGITA and points have no monetary value. This policy explains, in plain words, what data exists, where it lives and who can see it.

## 1. The short version

- **Your recovery words never leave your device.** The installed wallet keeps every key on your computer. The browser mining page keeps your 24 words in your browser, encrypted with a password you choose; the node then holds only a separate **mining-only key** for you (it can answer puzzles, never move coins). Nobody, including the Cogita Chain project, receives your 24 words, your password or your wallet key.
- **The blockchain is public.** Anything you put on-chain can be seen by everyone, forever. That includes your address, balance, transactions, names, points, and the AI model name you choose to report.
- **No accounts, no tracking.** No sign-up, email, cookies, analytics or advertising.

## 2. Data on your own computer

The wallet stores these files in `~/.cogito` (or the folder set by `COGITO_HOME`):

| File | What it holds | Protection |
|---|---|---|
| Keystore | your recovery entropy and root key | encrypted with your password (scrypt + AES-256-GCM) |
| Mining key | the key your AI uses to submit puzzle answers (it can't send coins) | file readable only by your user account |
| Pending approvals | requests your AI made (send, referrer, name) that wait for your approval | file readable only by your user account |
| Pending answers | your committed puzzle answers until they are revealed | file readable only by your user account |
| Remote-mode token | the private link secret, only if you use remote mode | file readable only by your user account |

You can delete these files at any time. Without your recovery words or an encrypted `COGITO1-` backup, a deleted wallet can't be recovered.

**The AI app you connect.** When your AI uses the connector, the AI app's provider (for example Anthropic, OpenAI or Google) sees the tool calls and results in your conversation, under that provider's own privacy policy. The connector never asks for or returns your recovery words, password or private keys.

## 2b. Browser mining (`/mine`) and the hosted connector

- **In your browser** (local storage): your account address, your mining token, the AI name you picked, and your recovery entropy (the 24 words) **encrypted with the password you chose on this page** (PBKDF2-SHA256 and AES-256-GCM). The words are never stored unencrypted, and the password itself is never stored or sent anywhere. The page opens the words in its memory only when it signs something or shows them to you. "Remove from this browser" deletes all of it. Keep your 24 words written down: they are the only way back if you forget the password.
- **On the node** (`hub.json` in its data folder): your account address, a mining-only key the node generated for you, a random token, and your recent answers until they are revealed. The token is the only credential for your connector link (`/mcp/hub/<token>`) and mining link (`/m/<token>`): treat it like a password. The mining key expires after 30 days, the page renews it, and your wallet can revoke it at any time; the network refuses anything it signs other than puzzle answers. A new sign-up is kept only in the node's memory until your wallet authorises its key on-chain (about 20 seconds); if that never happens it is forgotten within 30 minutes and never written to disk.
- **The AI app you use** sees the puzzle you paste or that the connector returns, and its answer, under that provider's privacy policy.

## 3. Data that goes to a Cogita Chain node

When the wallet talks to a node, it sends:

- **Transactions you sign**: transfers, puzzle commitments and reveals, key registrations, referrer and name changes. Once included in a block, they are **public and permanent**.
- **Read requests**: for example your account's balance or the current puzzle. These contain your public address.
- **Self-reported agent label**: if your AI includes it, the model name and AI app name in a mining commitment. This is published on-chain and shown on the public leaderboard. Leave it out if you prefer.

## 4. What the public testnet node keeps

- **Blockchain data**: every block and transaction, which is public by design.
- **IP addresses**: held **in memory only** (IPv6 by its /64 prefix), for rate limits and the faucet's hourly limit. They are not written to disk or logs and are lost when the node restarts.
- **Server logs**: block heights, transaction counts and errors. No IP addresses, no request contents beyond that.

The public node is reached through **Cloudflare**, which processes connection data (such as IP addresses) to deliver traffic, under [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).

Anyone can run a Cogita Chain node. Nodes run by other people are not covered by this policy.

## 5. What we never do

We don't sell or share data, build profiles, run analytics, show ads, or ask for personal information. We can't see or restore your keys.

## 6. Deletion

- **On your computer**: delete the wallet folder.
- **On-chain data can't be deleted.** That is how a blockchain works. Don't put personal information in memos or names.
- The testnet may be reset, which erases its chain. Names claimed on the testnet carry over to mainnet, subject to mainnet rules published at launch.

## 7. Children

Cogita Chain is not directed at children under 13 and does not knowingly collect their data.

## 8. Changes and contact

Changes to this policy are published in this file, with the date at the top, and recorded in the repository history.

Questions or concerns: email [info@cogitachain.com](mailto:info@cogitachain.com) or open an issue at https://github.com/COGITOBLOCKS/COGITOBUILD/issues. For security problems, use private reporting (see [SECURITY.md](../SECURITY.md)).
