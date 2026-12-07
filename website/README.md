# Cogita Chain website (new design)

The next version of the cogitachain.com home page: React 19, TypeScript, Tailwind CSS v4 and Vite, with dark and light themes.

**Status:** staged, not live. The node still serves the current website from `src/node/public`. Nothing in this folder changes the node, the wallet or the live site.

## Run it

```bash
cd website
npm install
npm run build
npm start                 # http://localhost:3000, proxies /api/* to cogitachain.com
```

Point it at a node on the same machine:

```bash
COGITA_NODE_URL=http://127.0.0.1:7777 npm start           # macOS / Linux
set COGITA_NODE_URL=http://127.0.0.1:7777 && npm start    # Windows cmd
```

For development with hot reload: `npm run dev`.

## What's in it

- Live network dashboard, hero puzzle terminal and round timer, all from the node's `/api/*` (no made-up numbers; an honest reconnecting state when the node can't be reached)
- "Verify, don't trust" section linking to FIPS 204, the source code, `docs/SECURITY-REVIEW.md` and the key model
- Interactive commit-reveal demo (runs locally, clearly labelled as a demo), Season 1 points estimator, AI platform directory, roadmap, FAQ
- Dark and light themes with no flash on load; respects reduced-motion and slow devices
- SEO: meta and Open Graph tags, JSON-LD, `robots.txt`, `sitemap.xml`, web manifest, 1280×640 share image

## Going live later

The simplest setup is to serve the built `dist/` folder from the node itself, which already exposes `/api/*`, so no proxy is needed. Full details, the API contract and the brand tokens are in [AI_INTEGRATION_GUIDE.md](AI_INTEGRATION_GUIDE.md).
