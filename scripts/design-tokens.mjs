// Writes the colours in assets/design-tokens.json into the stylesheets that use them, so the home page, the
// node's pages and the wallet cannot drift apart.
// Usage: npm run build:tokens   (after editing assets/design-tokens.json; test/design-tokens.test.ts checks it)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const tokens = JSON.parse(readFileSync(new URL('assets/design-tokens.json', root), 'utf8'));

// The home page uses the token names; the older pages have shorter ones of their own.
const SITE = { bg: 'bg', 'bg-raise': 'raise', 'bg-raise-2': 'raise-2', 'bg-sink': 'sink', fg: 'fg', 'fg-2': 'fg-2', 'fg-3': 'fg-3', 'fg-4': 'fg-4', line: 'line', 'line-2': 'line-2', field: 'field', accent: 'accent', 'accent-ink': 'accent-ink', 'accent-text': 'accent-text', focus: 'focus', good: 'good', warn: 'warn', bad: 'bad' };
const PAGES = { bg: 'bg', panel: 'raise', panel2: 'raise', sink: 'sink', line: 'line', line2: 'line-2', field: 'field', text: 'fg', text2: 'fg-2', muted: 'fg-3', accent: 'accent', 'accent-ink': 'accent-ink', 'accent-text': 'accent-text', accent2: 'fg-2', focus: 'focus', good: 'good', warn: 'warn', bad: 'bad' };
const TARGETS = [
  ['website/src/index.css', 'dark', SITE],
  ['website/src/index.css', 'light', SITE],
  ['src/node/public/brand.css', 'dark', PAGES],
  ['src/node/public/wallet.css', 'dark', PAGES],
];

/** Each stylesheet with its token blocks filled in: { path: text }. */
export function render() {
  const out = {};
  for (const [path, theme, names] of TARGETS) {
    const text = out[path] ?? readFileSync(new URL(path, root), 'utf8');
    const block = new RegExp(`([ \\t]*)/\\* tokens:${theme} [^]*?/\\* end tokens \\*/`);
    if (!block.test(text)) throw new Error(`${path} has no "tokens:${theme}" block`);
    out[path] = text.replace(block, (_, pad) => [
      `/* tokens:${theme} from assets/design-tokens.json: edit that file, then npm run build:tokens */`,
      ...Object.entries(names).map(([name, token]) => `--${name}: ${tokens[theme][token]};`),
      '/* end tokens */',
    ].map((l) => pad + l).join('\n'));
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [path, text] of Object.entries(render())) writeFileSync(new URL(path, root), text);
  console.log('design tokens written');
}
