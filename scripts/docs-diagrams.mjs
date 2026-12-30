// Draws the Mermaid diagrams of the documentation pages as SVG files in docs/diagrams/, named by their text.
//   npm run build:diagrams        (downloads Mermaid for this run; needs Playwright with Chromium)
// Run it after changing a diagram. test/docs-pages.test.ts fails while one is missing or left over.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'diagrams');
// Found next to the `npx` run (its packages are not dependencies of this project) or installed globally.
const places = [...(process.env.PATH ?? '').split(':').filter((p) => p.endsWith('node_modules/.bin')).map((p) => join(p, '..')), ...(process.env.NODE_PATH ?? '').split(':').filter(Boolean)];
const find = (name) => {
  for (const p of places) try { return createRequire(join(p, 'x.js')).resolve(name); } catch { /* next */ }
  throw new Error(`${name} was not found: use npm run build:diagrams`);
};
const { chromium } = createRequire(import.meta.url)(find('playwright'));
const mermaid = join(dirname(find('mermaid/package.json')), 'dist', 'mermaid.min.js');

const wanted = new Map();
for (const f of readdirSync(join(root, 'docs', 'guide')).filter((x) => x.endsWith('.md') && x !== 'README.md'))
  for (const m of readFileSync(join(root, 'docs', 'guide', f), 'utf8').matchAll(/^```mermaid\n([\s\S]*?)^```/gm)) wanted.set(createHash('sha256').update(m[1].trim()).digest('hex').slice(0, 16), m[1].trim());

mkdirSync(out, { recursive: true });
const have = new Set(readdirSync(out).map((f) => f.replace('.svg', '')));
for (const id of have) if (!wanted.has(id)) rmSync(join(out, `${id}.svg`));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.addScriptTag({ path: mermaid });
await page.evaluate(() => mermaid.initialize({ startOnLoad: false, theme: 'neutral', fontFamily: 'Arial, Helvetica, sans-serif', htmlLabels: false, flowchart: { htmlLabels: false } }));
let drawn = 0;
for (const [id, text] of wanted) {
  if (have.has(id) && !process.argv.includes('--all')) continue;
  const svg = await page.evaluate(async ([i, t]) => {
    const el = new DOMParser().parseFromString((await mermaid.render(`d${i}`, t)).svg, 'image/svg+xml').documentElement;
    const [, , w, h] = el.getAttribute('viewBox').split(/\s+/).map(Number);
    el.setAttribute('width', Math.ceil(w)); el.setAttribute('height', Math.ceil(h)); // an <img> needs a size
    return new XMLSerializer().serializeToString(el);
  }, [id, text]);
  writeFileSync(join(out, `${id}.svg`), `${svg}\n`);
  drawn++;
}
await browser.close();
console.log(`${wanted.size} diagrams, ${drawn} drawn`);
