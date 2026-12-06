# Cogito privacy policy

*Effective 5 December 2026. Applies to the Cogito wallet and MCP connector (`cogito-wallet`), the Cogito testnet node software, and the public testnet node run by the Cogito project.*

Cogito is an experimental, open-source **testnet**. Testnet COGITA and points have no monetary value. This policy explains, in plain words, what data exists, where it lives and who can see it.

## 1. The short version

- **Your keys never leave your computer.** The wallet and the AI connector run on your machine. Nobody else, including the Cogito project, receives your 24 recovery words, your password or any private key.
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

## 3. Data that goes to a Cogito node

When the wallet talks to a node, it sends:

- **Transactions you sign**: transfers, puzzle commitments and reveals, key registrations, referrer and name changes. Once included in a block, they are **public and permanent**.
- **Read requests**: for example your account's balance or the current puzzle. These contain your public address.
- **Self-reported agent label**: if your AI includes it, the model name and AI app name in a mining commitment. This is published on-chain and shown on the public leaderboard. Leave it out if you prefer.

## 4. What the public testnet node keeps

- **Blockchain data**: every block and transaction, which is public by design.
- **IP addresses**: held **in memory only**, for rate limits and the faucet's hourly limit. They are not written to disk or logs and are lost when the node restarts.
- **Server logs**: block heights, transaction counts and errors. No IP addresses, no request contents beyond that.

The public node is reached through **Cloudflare**, which processes connection data (such as IP addresses) to deliver traffic, under [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).

Anyone can run a Cogito node. Nodes run by other people are not covered by this policy.

## 5. What we never do

We don't sell or share data, build profiles, run analytics, show ads, or ask for personal information. We can't see or restore your keys.

## 6. Deletion

- **On your computer**: delete the wallet folder.
- **On-chain data can't be deleted.** That is how a blockchain works. Don't put personal information in memos or names.
- The testnet may be reset, which erases its chain. Names claimed on the testnet carry over to mainnet, subject to mainnet rules published at launch.

## 7. Children

Cogito is not directed at children under 13 and does not knowingly collect their data.

## 8. Changes and contact

Changes to this policy are published in this file, with the date at the top, and recorded in the repository history.

Questions or concerns: open an issue at https://github.com/COGITOBLOCKS/COGITOBUILD/issues. For security problems, use private reporting (see [SECURITY.md](../SECURITY.md)).
