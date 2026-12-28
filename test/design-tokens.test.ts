// One set of colours for the home page, the node's pages and the wallet, readable everywhere.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const root = new URL('..', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const tokens = JSON.parse(read('assets/design-tokens.json')) as Record<string, Record<string, string>>;

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('design tokens: every stylesheet has the current values (npm run build:tokens)', async () => {
  const { render } = (await import(new URL('scripts/design-tokens.mjs', root).href)) as { render(): Record<string, string> };
  for (const [path, text] of Object.entries(render())) assert.ok(read(path) === text, `${path} is out of date`);
});

test('design tokens: text reads at 4.5:1 and input borders and focus rings at 3:1', () => {
  for (const [theme, t] of Object.entries(tokens)) {
    for (const name of ['fg', 'fg-2', 'fg-3', 'fg-4', 'accent-text', 'good', 'warn', 'bad']) assert.ok(contrast(t[name], t.bg) >= 4.5, `${theme} ${name}`);
    for (const ground of ['bg', 'raise', 'raise-2', 'sink']) for (const name of ['field', 'focus']) assert.ok(contrast(t[name], t[ground]) >= 3, `${theme} ${name} on ${ground}`);
    assert.ok(contrast(t['accent-ink'], t.accent) >= 4.5, `${theme} accent-ink`);
  }
});

test('pages take their colours from brand.css and set no text under 12px', () => {
  const dir = 'src/node/public/';
  for (const file of readdirSync(new URL(dir, root)).filter((f) => /\.(html|css)$/.test(f))) {
    const text = read(dir + file);
    if (file.endsWith('.html')) assert.ok(!/--(bg|panel|line|text|muted|accent|good|warn|bad)\s*:/.test(text), `${file} sets its own tokens`);
    assert.ok(!/(?<![-\w])color:\s*var\(--accent\)/.test(text), `${file} uses the button pink for text: use --accent-text`);
    assert.ok(!/font(-size)?:[^;{}]*?(?<![\d.])(\d|1[01])(\.\d+)?px/.test(text), `${file} has text under 12px`);
  }
});
