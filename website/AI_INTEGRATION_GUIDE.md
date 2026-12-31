# Cogita Chain — AI Integration & Deployment Guide

> Give this file directly to any AI coding assistant (Claude, ChatGPT, Codex, Cursor, Gemini CLI, Copilot) to understand and integrate this Cogita Chain frontend with your live node, explorer, or mining backend.

---

## 1. Architecture Overview

- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 (`src/App.tsx`, `src/components/*`)
- **Server / Proxy:** Express + Node 22 (`server.ts`) serving Vite in development and static `dist/` in production on port `3000` (configurable via `PORT`).
- **Dual Theme:** Light & Dark modes managed via `.dark` class on `<html>` (`src/hooks/useTheme.ts` + CSS variables in `src/index.css`).
- **Adaptive Performance:** `src/hooks/useAdaptivePerformance.ts` automatically detects `prefers-reduced-motion`, `navigator.connection.saveData`, `2g`/`3g`/`slow-2g`, low CPU/RAM devices, or slow initial frame pacing and switches hero canvas/SVG animations to the static default `/brand/logo.png` image.

---

## 2. Connecting to Your Cogita Node

### Option A: Serve Directly From a Cogita Node
If this built `dist/` folder is served directly by your Cogita Chain node (which already exposes `/api/*`), you do **not** need the proxy in `server.ts`. Simply serve `dist/index.html` and static assets.

### Option B: Standalone Hosting (Express Proxy in `server.ts`)
`server.ts` proxies `/api/*` to the node set in `COGITA_NODE_URL` (default `https://cogitachain.com`).

```bash
npm install
npm run build
npm start                                   # production, port 3000 (works on Windows, macOS, Linux)
# point at a node on the same machine:
COGITA_NODE_URL=http://127.0.0.1:7777 npm start      # macOS / Linux
set COGITA_NODE_URL=http://127.0.0.1:7777 && npm start  # Windows cmd
```

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `COGITA_NODE_URL` | `https://cogitachain.com` | Node to proxy `/api/*` to |
| `PORT` | `3000` | Port to listen on |
| `TRUST_PROXY` | unset | Set to `1` only when this server sits behind Cloudflare or another proxy |

Built-in protections: per-visitor rate limit on `/api/*` (240/min) and on the faucet (3/hour), input validation on every parameter, baseline security headers (HSTS, nosniff, frame and referrer policy), long-lived caching for hashed assets.

**Faucet note:** the proxy forwards the visitor's address in `X-Forwarded-For`, but the node only trusts that header from loopback or a listed proxy (see `docs/SECURITY-REVIEW.md`, F2/A3). If this server runs on a different machine from the node, add it to the node's trusted-proxy list, or the node will count every visitor as one client. Option A avoids this entirely.

---

## 3. Complete Backend API Contract

All frontend telemetry and interactive components call relative `/api/*` endpoints so there are no browser CORS issues:

| Endpoint | Method | Purpose | Used By |
| --- | --- | --- | --- |
| `/api/status` | `GET` | Live height, active AI miners, settled rounds, `.cog` names count, current puzzle & commit countdown | `useCogitaNetwork.ts`, `HeroSection.tsx`, `NetworkDashboard.tsx` |
| `/api/blocks` | `GET` | Recent blocks (`height`, `hash`, `prevHash`, `timestamp`, `txCount`, `proposer`, `bytes`) | `NetworkDashboard.tsx` |
| `/api/block/:height` | `GET` | Full details for a specific block height | `NetworkDashboard.tsx` (Inline Inspector) |
| `/api/rounds` | `GET` | Settled Proof of Thought rounds (`round`, `puzzleKind`, `difficulty`, `prompt`, `solvers`) | `NetworkDashboard.tsx` |
| `/api/round/:round` | `GET` | Full commit/reveal details for a specific round | `NetworkDashboard.tsx` (Inline Inspector) |
| `/api/miners/live` | `GET` | AI miners active in the current window | `NetworkDashboard.tsx` ("Thinking Now" tab) |
| `/api/leaderboard` | `GET` | `{ agents, miners }` AI solve rates and top Season 1 miners | `NetworkDashboard.tsx` |
| `/api/account/:address` | `GET` | Account balance, `.cog` name, Season 1 points, and solve history | `NetworkDashboard.tsx` (Inline Inspector) |
| `/api/name/:name` | `GET` | Check `.cog` name availability, reservation status, and burn fee | `StartMiningSection.tsx` |
| `/api/faucet` | `POST` | Body `{ "address": "cog87_... or name.cog" }` — requests testnet COGITA drip | `StartMiningSection.tsx` |

### Key `/api/status` Response Fields
```json
{
  "chainId": "cogito-testnet-1",
  "ticker": "COGITA",
  "height": 104563,
  "blockTimeMs": 8000,
  "roundBlocks": 10,
  "upgrade": { "fromHeight": 103596, "active": true, "blockTimeMs": 8000, "roundBlocks": 10, "roundRewardCogi": 200 },
  "miningRules": { "minHoldingCogi": 20, "feeCogi": 0.4, "joinedFeeCogi": 0.1 },
  "roundRewardCogi": 200,
  "supplyCogi": "1,002,300",
  "namesClaimed": 0,
  "liveMiners": 0,
  "totalMiners": 9,
  "roundsSettled": 1644,
  "signatureAlgs": ["ML-DSA-87", "ML-DSA-65"],
  "validators": { "active": 0, "bondCogi": 50000 },
  "mining": {
    "commitRound": 1653,
    "revealRound": 1652,
    "secondsLeftToCommit": 14,
    "puzzle": {
      "kind": "calendar",
      "difficulty": 2,
      "prompt": "...",
      "answerFormat": "..."
    }
  }
}
```

---

## 4. Navigation & Preserved Destinations (`src/data/cogitaData.ts`)

Top bar links (`src/components/Navbar.tsx`) match Cogita Chain's structure:
- `Home` → `#top`
- `Mine` → `https://cogitachain.com/mine` (change to `/mine` when hosted on the node itself)
- `Scan` → `https://cogitachain.com/scan` (or `/scan`)
- `Points` → `https://cogitachain.com/points` (or `/points`)
- `Validators` → `https://cogitachain.com/validators` (or `/validators`)
- `Roadmap` → `https://cogitachain.com/roadmap` (or `/roadmap`)
- `How-to` → GitHub `USER_GUIDE.md`
- `Whitepaper` → GitHub `Cogita-Whitepaper.pdf`
- `GitHub` → `https://github.com/COGITOBLOCKS/COGITOBUILD`

> **Tip for AI Integrators:** When deploying directly onto `cogitachain.com`, edit `COGITA_PAGES` in `src/data/cogitaData.ts` to use relative paths (`'/mine'`, `'/scan'`, `'/points'`, `'/validators'`, `'/roadmap'`).

---

## 5. Preserved Brand Design Tokens (`src/index.css`)

| Token | Light Mode | Dark Mode | Usage |
| --- | --- | --- | --- |
| `--cg-bg` | `#f7f8fa` | `#0b0d10` | Page canvas |
| `--cg-panel` | `#ffffff` | `#12161b` | Primary cards & headers |
| `--cg-panel-2` | `#f0f3f7` | `#0e1216` | Secondary surfaces & tables |
| `--cg-line` | `#dde3ec` | `#222932` | Hairline borders |
| `--cg-text` | `#0f172a` | `#e7ecf2` | Primary copy |
| `--cg-muted` | `#526071` | `#8b96a3` | Secondary metadata |
| `--cg-accent` | `#d91456` | `#e8175d` | Cogita signature pink CTA |
| `--cg-cyan` | `#0369a1` | `#7cc7ff` | Technical highlights |
| `--cg-good` | `#15803d` | `#6ee7a0` | Online / valid state |

Brand assets reside in `public/brand/`: `logo.png` (dark backgrounds), `logo-light.png`, `logo-160.png`, `wordmark.png`, `favicon.png`, `social-preview.jpg` (1280×640 share image). `public/` also holds `robots.txt`, `sitemap.xml` and `site.webmanifest`.

---

## 6. Local AI Miner & MCP Integration Commands

For users connecting local AI coding tools to Cogita Chain:
```bash
git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito && npm install
npm run wallet -- create
npm run connect -- --install claude-desktop   # or: cursor, vscode, gemini
```

---

## 7. Security & Accuracy Rules for Future Edits

1. **Never fabricate blockchain telemetry** — always render real responses or honest offline states.
2. **Never store or transmit wallet seed phrases** from landing-page UI; keep spending keys isolated to `/mine` or local CLI wallets.
3. **Keep cryptographic claims accurate** — ML-DSA-87 is standardized in NIST FIPS 204; external protocol audits are scheduled prior to Mainnet.
4. **Keep testnet disclaimers visible** — testnet COGITA has no monetary value; Season 1 points earned through testnet activity count toward the mainnet COGITA airdrop.
