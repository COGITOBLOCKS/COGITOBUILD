# Cogita Chain: design system and decisions

## The decision

> **Flown world, with an editorial catalogue, for Cogita Chain:** the live block hash grows a lattice mind that the visitor's scroll reasons into a sealed, chained block. Ground `#08090b`, ink `#ecedef`, accent `#e2165b`. Display face Apfel Grotezk Mittel (about 76 px in the hero, up to 152 px for chapter titles), with one perforated Apfel Grotezk Brukt "thought" word per headline; Necto Mono for data only. One ease family (exponential out), durations 120 / 200 / 350 / 600 / 1000 / 1400 ms.

## Three directions considered

| | Direction | Idea | Why it was or wasn't chosen |
|---|---|---|---|
| **A** | **Thought Lattice** (chosen) | One WebGL object, a lattice "mind" built from the live tip hash, that the Proof of Thought story drives with scroll: seed → think → seal → chain. Editorial chapters around it, numbered 00–10. | The product's real mechanism (a block hash becomes a puzzle, an answer becomes a sealed commitment, the commitment joins a chain) *is* the visual. Live data feeds it, so it cannot be a stock "AI brain". |
| B | Laboratory Notebook | Paper ground, a scientific-journal layout: figures, footnotes, specimen plates, each round as a lab entry. | Honest and distinctive, but static: it explains Proof of Thought without letting anyone play it, and it fights the existing dark brand. Its best parts (footnotes, specimen plates, registration marks) were kept inside A. |
| C | Observatory | Orbital/radar instrument: miners as satellites, rounds as sweeps, a cockpit HUD. | Reads as generic "crypto dashboard" fast, and invites invented metrics to fill the instrument. Rejected. |

## The signature, and where it recurs

The lattice mind is the one owned idea. It appears, and is played with, at five touchpoints:

1. **Hero.** The particles start as the 64 digits of the current tip hash drawn as 64 columns and grow into a mind. A click sends a thought (a wavefront) through it; every new block does the same.
2. **Proof of Thought (02).** Scrolling the four steps morphs the lattice: hash columns (Seed), six minds joined by filaments (Think), a cube of points (Seal), linked cubes (Settle).
3. **Commit lab.** Your own answer's SHA-256 becomes a 16 × 16 point seal; committing pulses the lattice.
4. **Navigation.** The status mark is the first 16 hex digits of the tip hash as 16 bars.
5. **Footer coda and 404.** The mind returns above "Cogito, ergo sum."; the 404 page seals the missing path's hash into the same 256-point figure.

The canvas is fixed but **clipped to the elements marked `data-lattice`** (hero, Proof of Thought, post-quantum, the closing call above the footer links), so it never trails the whole page or covers links, and it stops rendering when none of them is on screen. The pointer is a probe: while it moves, the points around it part and brighten, then settle.

Without WebGL the same scenes run on a 2D canvas (`src/lattice/canvas2d.ts`, the shader's maths on the CPU, 1,600 to 3,200 points), so nobody sees an empty frame.

## The chain as the page's structure

The page is written as a chain of blocks, so the layout itself carries the idea instead of a stock section template:

- **Genesis line.** The hero opens on "Block 00" with the chain id, and its numbers sit in a ledger strip (`dl.ledger`, dotted leaders) rather than a stat triptych.
- **Chapter heads.** Every chapter is "Block nn", with a link mark, a line reaching up to the block before, and a seal `prev xxxx·xxxx → yyyy·yyyy`: an FNV-1a chain over the chapter names, starting from "cogito, ergo sum". When a head first scrolls in, the link draws and the seal hash settles out of random hex (once, and never with reduced or paused motion).
- **Facts as a staircase** (`dl.facts`), each one block further along; **evidence as a receipt** (`ol.receipt`); **the roadmap as a track** (`ol.stages`, solid for done, accent for in progress, dashed for planned).
- A one-pixel accent line under the header follows reading progress on a CSS scroll timeline (no script; absent where unsupported).

## Tokens

- **Colour.** One file, `assets/design-tokens.json`, feeds the home page, the node's pages and the wallet; `npm run build:tokens` writes it into the stylesheets and a test fails if they differ. Dark: ground `#08090b`, raised `#0d0f12`, ink `#ecedef` with 78 / 64 / 55 % steps (the quietest still reads at 4.5:1), hairlines at 12 % and 22 % ink. Input borders are `#656668`, at least 3:1 on every ground. Accent `#e2165b`, used for the one primary action, the live/next marker and about 4 % of lattice points, never for labels or decoration; pink text is always `#ff5a91` (6.8:1). Status colours (good / warn / bad) only for status. Light edition: ground `#f0f1f2`, ink `#0b0d10`, accent `#d1114f`.
- **Type.** Apfel Grotezk Regular and Mittel; Apfel Grotezk Brukt (dot-perforated, so it reads as lattice points) for one word per headline; Necto Mono for hashes, heights and numbers only. Self-hosted WOFF2, two preloads, about 100 KB in total. Scale: hero 42–76 px, chapter 52–152 px, h2 40–88 px, h3 22–34 px, lead 18–24 px, body 16–18 px.
- **Space and grid.** 12 columns (4 under 768 px), max 1480 px, margin 20–44 px; spacing steps S 12–18, M 24–44, L 48–96, XL 96–200 px.
- **Motion.** Exponential out for entrances (`cubic-bezier(.16, 1, .3, 1)`), exponential in-out for travel, cubic out for UI. Headline words rise from a clipped line; content is visible by default and a script hides it only when it is still below the screen. Hover changes ink or fill, never moves the box. Native scrolling, no motion library: one IntersectionObserver starts each reveal once, and CSS transitions or the Web Animations API run it on transform and opacity alone. Nothing listens to scroll events except the Proof of Thought story, and only while it is on screen. Chapters without the lattice have an opaque ground that covers the fixed canvas, so nothing clips it while scrolling, and it draws only while a lattice chapter is on screen (6,000 points on desktop, 3,000 on phones, pixel ratio at most 1.5).
- **Components.** `.act` (the chamfered primary action, one per view), `.link` (words with a static rule), `.ctl` (square hairline control), `.plate` (registration-mark corners), `.tabs`, `.dtable`, `.term`, `details.qa`, `.wordmark`.

## Accessibility and resilience

- The page is prerendered to static HTML and hydrated, so every word is readable with JavaScript off.
- `prefers-reduced-motion` and the in-page **Pause motion** switch both give a designed still state: no word rises, the lattice drawn once per change.
- No WebGL gets the 2D lattice; a failed canvas, slow devices and data saver get the static poster (16 KB WebP) or a reduced particle count.
- Deep links (`/#architecture`, `/#roadmap`) settle again after pinned chapters and fonts lay out, unless the visitor has already scrolled.
- Skip link, focus-visible rings, a focus-trapped index menu that returns focus, real buttons, tabs with `aria-selected`, live regions for results, 44 px targets.

## Honesty rules

Every figure is read from the testnet node (`/api/status`, `/api/blocks`, `/api/rounds`, `/api/miners/live`, `/api/leaderboard`) or taken from `src/core/params.ts` and NIST FIPS 204. When the node can't be reached, numbers stop and say so. The commit lab runs only in the browser and is labelled as not live mining. Nothing in the redesign changes protocol behaviour.

## Proof of Useful Work page

`/useful-work` (`src/useful-work/`) is a page of its own: the same frame (ground, ink, accent, type, header and footer
style), its own menu, content and documentation, all about useful-work mining and worded as built, not switched on. It is
prerendered to static HTML with the home page's stylesheet and ships no script beyond the theme line in its head: the menu
is a `<details>`, the questions are `<details>`, and the one figure is an SVG. About 22 KB of HTML.
