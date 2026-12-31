# 14. Website, explorer and web pages

Everything a visitor sees in a browser comes from two places:

1. **The node's own pages** in `src/node/public/` (plain HTML, CSS and a little JavaScript, no build step
   except two bundles). Every node serves them: the explorer, the points page, browser mining and so on.
2. **The React home page** in `website/` (React 19, Vite, Tailwind CSS v4). It is built once into
   `website/dist/` and then also served by the node at `/`.

## How a request is answered

```mermaid
flowchart TD
  R[Browser asks the node for a path] --> A{Path}
  A -->|/api/...| API[JSON API<br/>see Node and API]
  A -->|/mcp/hub/token| MCP[Hosted MCP connector]
  A -->|/m/token| ML[Mining link page]
  A -->|/ and new site built<br/>and COGITO_NEW_SITE is not 0| NEW[website/dist/index.html]
  A -->|/assets/..., /brand/..., /robots.txt,<br/>/sitemap.xml, /site.webmanifest| NEWF[Files from website/dist]
  A -->|/classic, /scan, /points, /mine, /wallet, /pay,<br/>/u, /teams, /validators, /roadmap, /privacy<br/>with or without .html| PAGE[src/node/public/*.html]
  A -->|/logo.png, /brand.css, /brand.js,<br/>/links.js, /mine.js, /qr.js ...| ASSET[src/node/public assets]
  A -->|/downloads/...| DL[Validator installers<br/>from scripts/validator]
  A -->|anything else| E404[404]
```

If `website/dist/index.html` does not exist (the site was never built) or `COGITO_NEW_SITE=0`, the classic
home page `src/node/public/index.html` is served at `/` instead. The classic page always stays reachable
at `/classic`.

## The node's pages (`src/node/public/`)

| Path | File | What it shows | Data it reads |
| --- | --- | --- | --- |
| `/classic` | `index.html` | The original one-page project site | `/api/status` and others |
| `/scan` | `scan.html` | **Cogita Scan**, the explorer (details below) | `/api/status`, `/api/blocks`, `/api/block/:h`, `/api/tx/:hash`, `/api/account/:a`, `/api/name/:n`, `/api/resolve/:x`, `/api/round/:r`, `/api/txs` |
| `/miners` | `miners.html` | **AI miners**: open puzzle, AI leaderboard, top miners, miners active now, top referrers and rounds in tabs, 20 a page (`/miners#top/3` is page 3 of the top miners); faucet and name check | `/api/status`, `/api/leaderboard`, `/api/miners/live`, `/api/rounds`, `/api/name/:n`, `POST /api/faucet` |
| `/points` | `points.html` | Season 1 points: totals, today's caps, what the next answer is worth, referral tree, ledger | `/api/points/:who` |
| `/mine` | `mine.html` + `mine.js` | Browser mining, wallet, staking, names, teams, validator tab | many, see [Wallets and clients](10-wallets-and-clients.md#browser-wallet-the-mine-page) |
| `/wallet` | `wallet.html` + `wallet.js` + `wallet.css` | The wallet app with AI chat (also the Windows and Mac app, the browser extension and the Android and iOS apps). On the website it shows *Get the app* links to the Windows, Mac and extension downloads | many, see [Wallet app](20-wallet-app.md) |
| `/pay` | `pay.html` + `qr.js` | Make a payment link, or open one: shows who to pay, amount, note and a QR code | `/api/resolve/:to` |
| `/u` | `profile.html` | A public profile: name, points, badges, quests | `/api/profile/:who` |
| `/teams` | `teams.html` | All teams and one team's members and points | `/api/teams`, `/api/team/:name` |
| `/validators` | `validators.html` | Validator list, uptime, how to become one | `/api/validators` |
| `/roadmap` | `roadmap.html` | The roadmap as a web page (built from `docs/ROADMAP.md` by `npm run build:roadmap`) | none |
| `/privacy` | `privacy.html` | The privacy policy (`docs/PRIVACY.md` as HTML) | none |
| `/docs`, `/docs/<name>` | made by `src/node/docs-pages.ts` | The documents in `docs/` as pages. New page: add it to `DOC_GROUPS` there, and to `DOC_PAGES` in `website/src/data/cogitaData.ts`, `sitemap.xml` and `llms.txt` (a test compares them). Changed diagram: `npm run build:diagrams` | none |

Shared files:

| File | Purpose |
| --- | --- |
| `brand.css` | Colours, fonts and layout shared by every page. |
| `brand.js` | Shared header, navigation and footer. Fetches a menu or documentation page as soon as someone points at its link. |
| `lists.js` | Lists of 20 with buttons to turn the page, for `/scan`, `/miners` and `/teams`. |
| `links.js` | Social, GitHub, whitepaper and docs links, plus `api` (base URL of the node) and `pages` (clean paths or `.html` names). Edit this one file to change links everywhere. |
| `mine.js` | Bundle built from `src/web/mine.ts` (`npm run build:web`). Contains the key derivation and signing code that runs in the browser. |
| `qr.js` | Bundle built from `src/web/qr.ts`; draws QR codes for payment links. |
| `logo.png`, `logo-160.png`, `logo-96.webp`, `favicon.png`, `wordmark.png` | Brand images. |

Asset URLs get a version suffix (package version plus start-up time), so browsers pick up new files after
a node restart.

### Cogita Scan (the explorer)

The explorer is a single page that routes with the part of the URL after `#`:

| URL | Shows |
| --- | --- |
| `/scan` or `/scan#/` | Network status, the newest 20 transactions and 20 blocks, how to mine with AI |
| `/scan#/txs/before-<height>.<index>` (or `after-`) | An older page of transactions. It stays the same while new blocks come |
| `/scan#/blocks/<height>` | The 20 blocks below this height |
| `/scan#/block/<height>` | One block: header fields, proposer, state root, every transaction |
| `/scan#/tx/<hash>` | One transaction: type, sender, payload, block, result |
| `/scan#/address/<cog87_... or name.cog>` | Balance, nonce, names, keys and their roles, recent activity |
| `/scan#/round/<number>` | One mining round: the puzzle, commits, reveals, the correct answer after settlement, who was paid |

```mermaid
sequenceDiagram
  participant U as Visitor
  participant S as scan.html
  participant N as Node API
  U->>S: opens /scan#/address/cogito.cog
  S->>N: GET /api/resolve/cogito.cog
  N-->>S: { address: "cog87_..." }
  S->>N: GET /api/account/cog87_...
  N-->>S: balance, nonce, keys, names, history
  S-->>U: renders the address view
  Note over S: the hash part changes → the page re-renders without reloading
```

`cogito.cog` in these examples stands for any claimed name.

### Payment links

A payment link is just a URL: `/pay?to=<name.cog or address>&amount=<COGITA>&memo=<note>`. The wallet CLI
prints one with `npm run wallet -- pay-link 25 "lunch"`. Opening it shows the request and a QR code. The
**Pay in my browser wallet** button opens `/mine?pay=1&to=...&amount=...&memo=...`, which fills in the Send
tab; nothing is sent until the payer confirms. Amount and memo are optional.

```mermaid
flowchart LR
  A[Payee: pay-link or the /pay form] --> B["/pay?to=cogito.cog&amount=25&memo=lunch"]
  B --> C[Payer opens the link or scans the QR]
  C --> D{How to pay}
  D -->|Browser| E["/mine?pay=1&... opens the Send tab filled in"]
  D -->|Installed wallet| F[cogito-wallet send cogito.cog 25 lunch]
  E --> G[Payer confirms → signed transfer → POST /api/tx]
  F --> G
```

### Hosting the node's pages elsewhere

The pages work on any static host (Vercel, Netlify, Cloudflare Pages, GitHub Pages). Copy
`src/node/public/` and in `links.js` set `api` to the node's public URL. The node already answers with
`access-control-allow-origin: *`, so cross-origin calls work. On hosts without clean URLs, set `pages` to
the `.html` names.

## The React home page (`website/`)

```text
website/
├── index.html                 Vite entry
├── server.ts                  Express server: development server and optional API proxy
├── vite.config.ts             React + Tailwind plugins, es2022 build
├── public/                    static files copied as is (robots.txt, sitemap.xml, brand images…)
└── src/
    ├── main.tsx               mounts <App/>
    ├── App.tsx                page layout: one section after another
    ├── index.css              design tokens (colours, fonts) and Tailwind layers
    ├── data/cogitaData.ts     links to node pages, social links, platform list, FAQ text
    ├── hooks/
    │   ├── useCogitaNetwork.ts      live network data
    │   ├── useTheme.ts              light / dark theme
    │   └── useAdaptivePerformance.ts  turns off heavy animation on slow devices
    └── components/            one file per section (Hero, NetworkDashboard, HowItWorks, …)
```

The page is a single scrolling layout built in `App.tsx`: Navbar, Hero (with the animated
`NeuralBrainCanvas`), NetworkDashboard, Trust, HowItWorks, WhyParticipate, Ecosystem, Technology,
SeasonOne, StartMining, BeyondMining, Roadmap, FAQ and Footer. Each section fades in with `Reveal`.

### Live data

`useCogitaNetwork` calls the node with **relative** URLs, so the site works on any node that serves it:

| Call | How often | Feeds |
| --- | --- | --- |
| `GET /api/status` | every 4 s | height, current round, live miner count, countdown to the next phase (updated every 0.5 s locally) |
| `GET /api/blocks`, `/api/rounds`, `/api/miners/live`, `/api/leaderboard`, each only the few rows shown | every 10 s, while the page is in view | the dashboard's recent blocks, rounds, miners and leaders |

`useAdaptivePerformance` switches to a static fallback (no canvas animation) when the visitor prefers
reduced motion, has data saver on, or the device looks slow.

### Two ways to deploy it

```mermaid
flowchart TB
  subgraph A[Option A: served by the node, recommended]
    B1[cd website && npm ci && npm run build] --> B2[website/dist]
    B2 --> B3[Node serves it at /<br/>and answers /api itself]
  end
  subgraph B[Option B: standalone]
    C1[npm run build, then npm start] --> C2[Express on PORT 3000]
    C2 -->|/api/* proxied with a short cache| C3[COGITA_NODE_URL<br/>default https://cogitachain.com]
    C2 -->|/mine, /wallet, /scan, /miners, /points, /validators,<br/>/roadmap, /privacy, /teams, /pay, /u, /classic| C4[302 redirect to the node]
  end
```

Option B, the standalone Express server (`website/server.ts`), adds protection of its own:

| Feature | Detail |
| --- | --- |
| Allowed API routes | Only `/api/status`, `/api/blocks`, `/api/rounds`, `/api/leaderboard`, `/api/miners/live`, `/api/block/:height`, `/api/round/:round`, `/api/account/:address`, `/api/name/:name` and `POST /api/faucet`. Anything else under `/api` gets 404. |
| Input checks | Heights and rounds must be 1–12 digits; addresses and names only letters, digits, `.`, `_`, `-`. |
| Cache | Successful answers are cached for 2–10 s (status 2 s, blocks and rounds 3 s, leaderboard 5 s, a block 10 s), at most 2,000 entries. |
| Rate limits | 240 API requests a minute per visitor; faucet 3 an hour per visitor. The visitor's IP is passed to the node in `X-Forwarded-For`. |
| Headers | `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and HSTS in production. |
| Offline node | Returns `503 { offline: true }` so the page can show the testnet as unreachable. |

Commands, run inside `website/`:

| Command | What it does |
| --- | --- |
| `npm run dev` | Express with Vite in development mode (hot reload; `DISABLE_HMR=true` turns hot reload off). |
| `npm run build` | Builds `dist/`. |
| `npm start` | Express in production mode, serving `dist/`. |
| `npm run lint` | Type check (`tsc --noEmit`). |
| `npm run preview` | Vite's own preview of the build. |

`website/AI_INTEGRATION_GUIDE.md` has notes for changing the site: the API contract it relies on, the
navigation targets in `cogitaData.ts` and the brand design tokens in `index.css`.
