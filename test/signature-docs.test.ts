// The site and the docs say what PARAMS.falcon says, in every phase.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { falconNotice, falconPhase } from '../src/core/falcon-notice.ts';
import { NOT_SCHEDULED } from '../src/core/params.ts';
import { documents, render } from '../scripts/signature-docs.ts';

const root = new URL('..', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const OFF = { fromHeight: NOT_SCHEDULED, untilHeight: NOT_SCHEDULED };
const ON = { fromHeight: 200_000, untilHeight: NOT_SCHEDULED };
const BACK = { fromHeight: 200_000, untilHeight: 250_000 };

test('docs and site texts match PARAMS.falcon (npm run build:signatures)', () => {
  for (const [path, text] of Object.entries(render())) assert.ok(read(path) === text, `${path} is out of date`);
});

test('switching on, back and off again changes every text, and leaves no trace', () => {
  const off = render(OFF);
  const on = render(ON, (p) => off[p] ?? read(p));
  const back = render(BACK, (p) => on[p] ?? read(p));
  assert.ok(documents().length > 15);
  for (const path of Object.keys(off)) {
    assert.match(on[path], /Falcon-1024[^.]* block 200,000|block 200,000/, path);
    assert.match(back[path], /250,000/, path);
    assert.ok(!off[path].includes('hosted mining keys can use Falcon'));
  }
  assert.deepEqual(render(ON, (p) => on[p] ?? read(p)), on); // running it twice changes nothing
  assert.deepEqual(render(OFF, (p) => back[p] ?? read(p)), off);
  JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(on['website/index.html'])![1]);
});

test('no page says "always ML-DSA-87" without being on the list', () => {
  const on = render(ON);
  let found = 0;
  const files = ['website/index.html', 'website/public/llms.txt', ...readdirSync(new URL('website/src/components/', root)).map((f) => `website/src/components/${f}`), 'website/src/data/cogitaData.ts', ...readdirSync(new URL('src/node/public/', root)).filter((f) => f.endsWith('.html')).map((f) => `src/node/public/${f}`)];
  for (const f of files) for (const m of (on[f] ?? read(f)).matchAll(/\b(?:every|all) (?:\w+ )?(?:keys?|signatures?|accounts?|transactions?|blocks?)\b[^.<\n]*ML-DSA-87[^.\n]*\.|ML-DSA-87[^.\n<]{0,80}\b(?:on|for) (?:every|all) (?:keys?|signatures?|transactions?|blocks?)\b[^.\n]*\./gi)) {
    found++;
    const after = (on[f] ?? read(f)).slice(m.index, m.index + m[0].length + 160);
    assert.match(after, /One exception/, `${f}: "${m[0].trim()}" needs an entry in CLAIMS`);
  }
  assert.ok(found >= 8, `only ${found} found: is the pattern still right?`);
});

test('the announcement follows the block', () => {
  assert.equal(falconNotice(1, OFF), null);
  const said = (h: number, plan: typeof ON) => [falconPhase(h, plan), falconNotice(h, plan)!.headline];
  assert.deepEqual(said(200_000, ON), ['scheduled', 'Mining signatures start moving to Falcon-1024 at block 200,000']);
  assert.deepEqual(said(200_001, ON), ['active', 'The move to Falcon-1024 mining signatures started at block 200,000']);
  assert.match(falconNotice(200_001, ON)!.text, /If we meet problems, mining goes back to ML-DSA-87/);
  assert.equal(said(250_000, BACK)[0], 'returning');
  assert.equal(said(250_001, BACK)[0], 'returned');
});
