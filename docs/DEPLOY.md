# Hosting a Cogito testnet node

A node needs very little: about 200 MB of RAM, 1 CPU core, and roughly **40 MB of disk per day** of chain at the default 20-second blocks (post-quantum signatures are large; see the whitepaper).

## Option A: your Windows laptop + Cloudflare Tunnel (free, for demos)

1. Install **Node.js 20+** from nodejs.org and **Git** from git-scm.com.
2. In PowerShell:
   ```powershell
   git clone https://github.com/COGITOBLOCKS/COGITOBUILD cogito
   cd cogito
   npm install
   npm run node
   ```
   Open http://localhost:7777 for the website, http://localhost:7777/scan for the explorer and http://localhost:7777/points for the points page.
3. Make it public without opening router ports: install `cloudflared` (`winget install Cloudflare.cloudflared`), then in a second window:
   ```powershell
   cloudflared tunnel --url http://localhost:7777
   ```
   It prints a public `https://….trycloudflare.com` URL. Share that as the testnet node URL. For a stable URL on your own domain, create a named tunnel in the Cloudflare dashboard.
4. Keep it up: set Windows power settings so the laptop **never sleeps when plugged in**, and set closing the lid to "Do nothing". If the laptop sleeps or loses Wi-Fi, the testnet stops producing blocks. It resumes when the node restarts, with no data lost.

## Option B: a small VPS (about $5–10 a month, recommended for a public testnet)

Any Ubuntu VPS with 1 GB of RAM works.

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash - && sudo apt-get install -y nodejs git
git clone https://github.com/COGITOBLOCKS/COGITOBUILD cogito && cd cogito && npm install
sudo npm i -g pm2
pm2 start "npm run node" --name cogito && pm2 save && pm2 startup
```

Put Caddy or Cloudflare in front for HTTPS.

## Docker

```bash
docker build -t cogito .
docker run -d -p 7777:7777 -v cogito-data:/app/data --name cogito cogito
```

## Secrets

`data/keys.json` holds the validator and faucet seeds. Back it up somewhere offline. Anyone with that file can produce blocks and drain the faucet. It is excluded from git by `.gitignore`.

## Spam protection (node settings)

These are node policy, not consensus: changing them never changes which blocks are valid.

| Variable | Default | What it does |
|---|---|---|
| `COGITO_TX_RATE_PER_MIN` | 30 | Sustained `POST /api/tx` requests per minute per client IP (an AI miner needs about 3). |
| `COGITO_TX_RATE_BURST` | 20 | Requests a client can send at once before the per-minute rate applies. |
| `COGITO_MEMPOOL_MAX` | 5000 | When this many transactions are waiting, new ones get `503` until the next block. Faucet drips are not blocked. |
| `COGITO_TRUST_PROXY` | 1 | Reads the client IP from `CF-Connecting-IP` / `X-Forwarded-For`. Set to `0` if the node is exposed directly with nothing in front, so those headers can't be faked. |

Refused requests get `429` (rate limit) or `503` (mempool full), with a `Retry-After` header. Follower nodes pass the user's IP to the validator, so users are limited individually, not as one follower.

## Local devnet (development only)

`COGITO_DEV_FAST=1 npm run node` starts a separate chain, `cogito-devnet`, with 1-second blocks and a 2-second faucet cooldown. A round takes about 4 seconds instead of 80, so you can try mining, sends and names quickly. Use the same variable for the wallet (`COGITO_DEV_FAST=1 npm run wallet -- …`) so it signs for the devnet.

It has its own chainId, so devnet transactions are rejected by the testnet and the other way round, and a devnet node refuses to start on a testnet data folder. **Never set it on a public node.**


## Website, Cogito Scan and points page

Every node serves three separate pages from `src/node/public/`:

| Page | Path | What |
|---|---|---|
| Website | `/` | Project site: how it works, Season 1, start mining, faucet, names, roadmap, FAQ |
| Cogito Scan | `/scan` | Explorer: blocks, txs, addresses, names, rounds, leaderboards (`/scan#/address/…` etc.) |
| Points | `/points` | Points, today's caps, next-answer value, referral tree, ledger (`/points#name.cog`) |

**Links and social media:** edit `src/node/public/links.js`. It holds the X, Telegram, Discord, YouTube, blog, Reddit, Farcaster and email links (empty ones show a dimmed "coming soon" icon) plus the GitHub, whitepaper and docs links used by every page's header and footer.

**Hosting the pages on their own** (Vercel, Netlify, Cloudflare Pages, GitHub Pages): copy the files in `src/node/public/` and, in `links.js`, set `api` to the public node URL (for example `https://testnet.example.com`). The node already sends `access-control-allow-origin: *`. On hosts without clean URLs (GitHub Pages), set `pages` to `/scan.html` and `/points.html`.
