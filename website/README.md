# Cogita Chain website

The cogitachain.com home page: React 19, TypeScript, Tailwind CSS v4 and Vite, with CSS transitions and the Web Animations API for motion (no motion library) and a small hand-written WebGL renderer for the Thought Lattice. The design system and the reasoning behind it are in [DESIGN.md](DESIGN.md).

The node serves the built page at `/` whenever `website/dist/index.html` exists (set `COGITO_NEW_SITE=0` to fall back to the classic page, which stays at `/classic`). The other pages (`/mine`, `/scan`, `/points`, `/validators`, …) live in `src/node/public` and share the same tokens and fonts through `brand.css`.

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

- **Thought Lattice**: a WebGL particle mind grown from the live tip hash, driven by the Proof of Thought story as you scroll (seed, think, seal, chain). Clipped to its own chapters; a static poster stands in without WebGL or JavaScript.
- Eight sections: the live puzzle hero with a countdown to the next scheduled upgrade, Proof of Thought, the architecture (post-quantum signatures, batched answers, Dovetail signature proofs and Plonky3 private transfers, each with its start block), the live network, AI agents, validators (with the node upgrade note), start mining, and questions. The countdown reads the node's `/api/status` `upgrades` list, and falls back to the planned heights in `src/data/cogitaData.ts` while a node older than 0.7.0 answers.
- Every number comes from the node's `/api/*` or `src/core/params.ts`; when the node can't be reached, numbers stop and say so.
- Prerendered HTML (`scripts/prerender.mjs`) hydrated by React, so the page reads with JavaScript off and search engines see all of it.
- Dark and light editions with no flash on load; `prefers-reduced-motion` and an in-page Pause motion switch.
- Fonts: Apfel Grotezk and Necto Mono by Collletttivo, SIL Open Font License (`src/fonts/`), self-hosted.
- SEO: meta and Open Graph tags, JSON-LD, `robots.txt`, `sitemap.xml`, web manifest, 1280×640 share image.

To refresh the no-WebGL poster after changing the lattice, run the node with a built site and `node scripts/poster.cjs http://127.0.0.1:7777/ /tmp/poster.png`, then crop and save it as `public/brand/lattice-poster.webp`.

## Going live later

The simplest setup is to serve the built `dist/` folder from the node itself, which already exposes `/api/*`, so no proxy is needed. Full details, the API contract and the brand tokens are in [AI_INTEGRATION_GUIDE.md](AI_INTEGRATION_GUIDE.md).
