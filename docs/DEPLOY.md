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
   Open http://localhost:7777 to see the dashboard.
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
