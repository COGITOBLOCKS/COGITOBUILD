# Hosting a Cogita testnet node

A node needs very little: about 200 MB of RAM, 1 CPU core, and roughly **60 MB of disk per day** of chain when signatures are stored apart (see the [whitepaper](WHITEPAPER.md#141-storing-signatures-apart)). Blocks come every 8 seconds since block 103,596 (31 December 2026): a node on an older version stops there until it is updated.

## The public testnet: cogitachain.com

The public testnet runs on the Cogita server behind a **named Cloudflare tunnel**, so its address never changes:

| Address | What |
|---|---|
| https://cogitachain.com | website (and `/mine`, `/scan`, `/points`, `/privacy`, the API, the hosted connector) |
| https://www.cogitachain.com | same site |

Setting it up (once, already done for cogitachain.com):
1. Cloudflare dashboard → **Zero Trust → Networks → Tunnels → Create a tunnel** (type *Cloudflared*), name it `cogito-testnet`.
2. Copy the tunnel **token** from the install command it shows (the long string after `--token`). Treat it as a password.
3. **Public hostnames:** add `cogitachain.com` and `www.cogitachain.com`, service type **HTTP**, URL `127.0.0.1:7777`.
4. On the server, install the tunnel service with the command the dashboard shows (`cloudflared.exe service install <token>`, in an Administrator Command Prompt), then run setup once with your address so it stops opening a free tunnel:
   ```powershell
   & ([scriptblock]::Create((irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1))) -PublicUrl https://cogitachain.com
   ```
   Setup remembers it, so later updates (running setup with no options) keep it. `stop.ps1` never touches the Cloudflare service.

## Option A: your Windows server (one command)

Open **PowerShell** (Start menu, type "PowerShell") and paste:

```powershell
irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1 | iex
```

It installs Node.js, Git and cloudflared (via winget), downloads Cogita to `%USERPROFILE%\cogito`, stops the server sleeping while plugged in (lid closed included), and starts the testnet now and at every log-in. At the end it prints:

- the website on the server: http://127.0.0.1:7777 (explorer at `/scan`, points at `/points`)
- the **public testnet address** (`https://….trycloudflare.com`) to share with miners

Everyday commands (in PowerShell):

| What | Command |
|---|---|
| Is it running? Public address? | `powershell -ExecutionPolicy Bypass -File $HOME\cogito\scripts\windows\status.ps1` |
| Stop (node, tunnel and remote mining) | `powershell -ExecutionPolicy Bypass -File $HOME\cogito\scripts\windows\stop.ps1` |
| Mine from claude.ai web or phone | double-click `Start Remote Mining.cmd` in `%USERPROFILE%\cogito`; the connector URL is saved to `cogito-data\connector-url.txt` ([User Guide §4c](USER_GUIDE.md#4c-web-and-mobile-apps-remote-mode)) |
| Update to the latest code | run the setup command again |

Good to know:
- **Back up the node keys** offline: double-click `Backup Node Keys.cmd` and save the file to a USB stick. The validator and faucet keys are stored encrypted for your Windows account (`cogito-data\keys.protected.json`, Windows DPAPI), so only that account on that computer can open them, and the backup is what lets you restore elsewhere. Chain data and logs live in the same folder, outside the code.
- **Hardened signing:** setup upgrades Node.js to 24 or newer, whose built-in OpenSSL signs blocks and faucet payments with ML-DSA code hardened against timing attacks. `status.ps1` shows `Signing: OpenSSL … (hardened)`.
- The node listens only on the server (`127.0.0.1`); the public reaches it through the Cloudflare tunnel, so no router ports are opened.
- If the node or tunnel stops, it restarts within ~10 s (`supervisor.log` records this). Remote mining is not supervised: after a restart, double-click the launcher again and update the connector URL.
- **The free address changes whenever the server restarts.** For a permanent address you need a domain on Cloudflare: create a named tunnel in the Cloudflare dashboard (Zero Trust → Networks → Tunnels), point it at `http://127.0.0.1:7777`, copy its token, and run:
  ```powershell
  & ([scriptblock]::Create((irm https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/windows/setup.ps1))) -TunnelToken <token>
  ```

<details><summary>Manual steps (if you prefer)</summary>

1. Install **Node.js 20+** and **Git**, then: `git clone https://github.com/COGITOBLOCKS/COGITOBUILD cogito; cd cogito; npm install; npm run node`
2. In a second window: `winget install Cloudflare.cloudflared`, then `cloudflared tunnel --url http://localhost:7777`. Share the printed `https://….trycloudflare.com` address.
3. Set Windows to never sleep when plugged in, and closing the lid to "Do nothing".
</details>

## Google Cloud (step by step)

**[CLOUD.md](CLOUD.md)** moves the running testnet, chain and keys included, to a Google Cloud VM: one setup command, `sudo cogito import`, and the same Cloudflare tunnel. Node, traffic bots and remote mining run as services there.

## Option B: a small VPS (about $5–10 a month, recommended for a public testnet)

Any Ubuntu VPS works; the Google Cloud script works there too (`curl -fsSL https://raw.githubusercontent.com/COGITOBLOCKS/COGITOBUILD/main/scripts/cloud/setup.sh | sudo bash`, then follow [CLOUD.md](CLOUD.md) from step 3). By hand:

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

The validator and faucet seeds are stored encrypted in `data/keys.protected.json`: with Windows DPAPI on Windows, or with `COGITO_KEYS_PASSWORD` elsewhere. Without either they stay in plain `data/keys.json`, so set the password on a VPS. An old plain `keys.json` is encrypted automatically at start-up. Make an offline backup with `npx tsx src/tools/node-keys.ts export <file>`; to restore, put the backup in the data folder as `keys.json`, remove `keys.protected.json`, and start the node. `COGITO_KEYS_PROTECT=0` keeps plain storage. Anyone with the plain seeds can produce blocks and drain the faucet. The data folder is excluded from git.

## Spam protection (node settings)

These are node policy, not consensus: changing them never changes which blocks are valid.

| Variable | Default | What it does |
|---|---|---|
| `COGITO_TX_RATE_PER_MIN` | 30 | Sustained `POST /api/tx` requests per minute per client IP (an AI miner needs about 3). |
| `COGITO_TX_RATE_BURST` | 20 | Requests a client can send at once before the per-minute rate applies. |
| `COGITO_READ_RATE_PER_MIN` | 900 | API reads (`GET /api/…`) per minute from one client IP. Requests from the same machine without a proxy header are not limited. |
| `COGITO_READ_RATE_BURST` | 300 | API reads one IP may make at once before the per-minute rate applies. |
| `COGITO_SYNC_RATE_PER_MIN` | 60 | Full-block downloads (`/api/blocks/from/…`, up to 200 blocks for a follower) per minute from one client IP. |
| `COGITO_SYNC_RATE_BURST` | 60 | Full-block downloads one IP may start at once. |
| `COGITO_MEMPOOL_MAX` | 5000 | When this many transactions are waiting, new ones get `503` until the next block. Faucet drips are not blocked. |
| `COGITO_TRUST_PROXY` | 1 | Reads the client IP from `CF-Connecting-IP` (else the last `X-Forwarded-For` entry), **but only for requests arriving from loopback** (a Cloudflare tunnel or Caddy on the same machine) or from `COGITO_TRUSTED_PROXIES`. A client connecting directly can't fake its address. `0` ignores the headers completely. IPv6 clients share one limit per /64. |
| `COGITO_TRUSTED_PROXIES` | (none) | Comma-separated proxy or follower-node IPs whose forwarded client IP is trusted, e.g. a follower that passes on its users' addresses. |
| `COGITO_FAUCET_PER_HOUR` | 200 | Total faucet drips per rolling hour, whoever asks (5,000 COGITA/h). Stops a drain even across many addresses. |

Refused requests get `429` (rate limit) or `503` (mempool full), with a `Retry-After` header. Follower nodes pass the user's IP to the validator, so users are limited individually, not as one follower.

## Traffic bots and stress tests (optional)

Five bots can keep the testnet busy: each sends **40 random transfers a day** to the others, and **three times a day**, at random times, they and 100 helper accounts push as many transfers as the node accepts for 60 s. Each burst writes a report.

| What | How |
|---|---|
| Switch on / off | double-click `Start Traffic Bots.cmd` / `Stop Traffic Bots.cmd` in the cogito folder (the supervisor starts them within 10 s and keeps them running) |
| One burst now | `Run Stress Test Now.cmd` |
| Results | `cogito-data\bots\traffic.log` and one JSON report per burst in `bots\bursts.jsonl`; `status.ps1` shows today's count and the last burst |
| Tune | `BOT_DAILY_TX`, `BOT_BURSTS`, `BURST_SECONDS`, `BURST_HELPERS` environment variables |

They fund themselves from the faucet key and use the node's operator token (`cogito-data\admin-token`) to skip the per-IP limit; validation and the mempool cap still apply. A burst fills blocks to the 500-transaction limit (up to ~7 MB each), so three bursts add roughly 60 MB of chain a day. Linux/VPS: `COGITO_DATA=./data npx tsx src/tools/traffic-bots.ts`.

## Local devnet (development only)

`COGITO_DEV_FAST=1 npm run node` starts a separate chain, `cogito-devnet`, with 1-second blocks and a 2-second faucet cooldown. A round takes about 4 seconds instead of 80, so you can try mining, sends and names quickly. Use the same variable for the wallet (`COGITO_DEV_FAST=1 npm run wallet -- …`) so it signs for the devnet.

It has its own chainId, so devnet transactions are rejected by the testnet and the other way round, and a devnet node refuses to start on a testnet data folder. **Never set it on a public node.**


## Scheduled upgrades (no reset needed)

Some rule changes are **scheduled**: they switch on at a fixed future round, so existing chain data keeps working. Update the node any time **before** that round:

```bash
git pull && npm install                              # node code
cd website && npm ci && npm run build && cd ..      # home page (Windows setup does this for you)
# then restart the node (Windows server: run setup again)
```

| Change | Switches on | Check the current round |
|---|---|---|
| Puzzle generator v2 (new puzzle types) | testnet round **25,000** (~11.5 days after genesis) | `curl <node>/api/status` → `mining.commitRound` |

If a node keeps running old code past that round, it grades new rounds with the old puzzles. Once updated, it can't load that stretch of chain and must be reset as described below. **Users don't need to do anything** for puzzle changes.

## Resetting the testnet (after a consensus change)

When the rules change (commits marked `[consensus]`), old chain data can't be loaded and the node says so on start-up. To reset:

```bash
# 1. stop the node (Ctrl+C, or: pm2 stop cogito)
git pull && npm install
mv data data-old-$(date +%F)     # keep the old chain as a backup; Windows: ren data data-old
npm run node                      # creates a fresh genesis, validator and faucet keys
```

- **Followers** do the same (their saved `genesis.json` belongs to the old chain).
- **Users** run `git pull && npm install`, then `npm run wallet -- authorize-mining` to register their mining key on the new chain. Addresses and the 24 words don't change; balances, names and points start over.

## Website, Cogita Scan and points page

Every node serves these pages from `src/node/public/`. Each has the same top navigation (Home, Mine, Scan, Points, How-to, Whitepaper, GitHub) and footer:

| Page | Path | What |
|---|---|---|
| Website | `/` | Project site: how it works, platforms, Season 1, start mining, faucet, names, roadmap, FAQ |
| Mine | `/mine` | Browser mining with any AI; connector link; invite links (`/mine?ref=name.cog`) |
| Cogita Scan | `/scan` | Explorer: blocks, txs, addresses, names, rounds, leaderboards (`/scan#/address/…` etc.) |
| Points | `/points` | Points, today's caps, next-answer value, referral tree, ledger (`/points#name.cog`) |
| Privacy | `/privacy` | `docs/PRIVACY.md` as a web page (for connector directory listings). After editing the markdown, regenerate the block in `privacy.html` with `pandoc docs/PRIVACY.md -f gfm -t html5`; a test checks the headings match. |

**Links and social media:** edit `src/node/public/links.js`. It holds the X, Telegram, Discord, YouTube, blog, Reddit, Farcaster and email links (empty ones show a dimmed "coming soon" icon) plus the GitHub, whitepaper and docs links used by every page's header and footer.

**Hosting the pages on their own** (Vercel, Netlify, Cloudflare Pages, GitHub Pages): copy the files in `src/node/public/` and, in `links.js`, set `api` to the public node URL (for example `https://testnet.example.com`). The node already sends `access-control-allow-origin: *`. On hosts without clean URLs (GitHub Pages), set `pages` to `/scan.html` and `/points.html`.
