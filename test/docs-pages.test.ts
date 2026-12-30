// The documentation pages: every link leads somewhere, every list names the same pages.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { DOC_PAGES, SITE_PAGES, diagramFile, docsPage, renderMarkdown, resolveLink } from '../src/node/docs-pages.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const PATHS = ['/docs', ...DOC_PAGES.map((p) => `/docs/${p.slug}`)];
const pages = new Map(PATHS.map((p) => [p, docsPage(p)!]));
const site = new Set(SITE_PAGES.map(([p]) => p));

test('each page has its own title, description, address, one h1 and no repeated id', () => {
  const seen = new Set<string>();
  for (const [path, html] of pages) {
    const title = /<title>(.*?) · Cogita Chain<\/title>/.exec(html)![1];
    const about = /<meta name="description" content="(.*?)" \/>/.exec(html)![1];
    assert.ok(title.length <= 60 && about.length >= 70 && about.length <= 165, `${path}: title ${title.length}, description ${about.length}`);
    for (const t of [title, about]) assert.ok(!seen.has(t) && seen.add(t), `${path} repeats "${t}"`);
    assert.ok(html.includes(`<link rel="canonical" href="https://cogitachain.com${path}" />`));
    assert.equal(html.match(/<h1/g)?.length, 1, path);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${path} repeats an id`);
    for (const m of html.matchAll(/<img[^>]* src="([^"]*)"/g)) assert.ok(diagramFile(m[1]), `${path}: picture ${m[1]}`);
    JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]);
  }
  assert.equal(docsPage('/docs/nothing'), null);
  assert.equal(docsPage('/docs/../package.json'), null);
});

test('every link and section on the pages, menus and home page exists', () => {
  const check = (href: string, from: string) => {
    if (/^(https?:|mailto:)/.test(href)) {
      const file = /^https:\/\/github\.com\/COGITOBLOCKS\/COGITOBUILD\/(?:blob|tree)\/main\/([^#?]+)/.exec(href)?.[1];
      if (file) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `${from}: ${file} is not in the repository`);
      return;
    }
    const [path, hash] = href.split('#');
    const to = path || from;
    if (/\.(css|js|png|svg)(\?|$)/.test(to)) return;
    if (site.has(to)) return;
    assert.ok(pages.has(to), `${from}: no page ${href}`);
    if (hash) assert.ok(pages.get(to)!.includes(` id="${decodeURIComponent(hash)}"`), `${from}: no section ${href}`);
  };
  for (const [path, html] of pages) for (const m of html.matchAll(/<a [^>]*?href="([^"]*)"/g)) check(m[1].replace(/&amp;/g, '&'), path);
  for (const f of ['src/node/public/links.js', 'website/src/data/cogitaData.ts', 'src/node/public/points.html', 'src/node/public/roadmap.html'])
    for (const m of read(f).matchAll(/['"](\/docs[^'"]*|https:\/\/github\.com\/COGITOBLOCKS\/COGITOBUILD\/(?:blob|tree)\/main\/[^'"]*)['"]/g)) check(m[1], f);
});

test('the sitemap, llms.txt, the home page and the /docs list name the same pages', () => {
  const all = [...site, ...PATHS].sort();
  assert.deepEqual([...read('website/public/sitemap.xml').matchAll(/<loc>https:\/\/cogitachain\.com(.*?)<\/loc>/g)].map((m) => m[1]).sort(), all);
  const llms = read('website/public/llms.txt');
  for (const p of PATHS) assert.ok(llms.includes(`(https://cogitachain.com${p})`), `llms.txt: ${p}`);
  const home = /DOC_PAGES[^=]*= \[([\s\S]*?)\n\];/.exec(read('website/src/data/cogitaData.ts'))![1];
  assert.deepEqual([...home.matchAll(/\['([^']+)', '([^']+)'\]/g)].map((m) => [m[1], m[2]]), DOC_PAGES.map((p) => [p.slug, p.label]));
  for (const p of all) if (p !== '/docs') assert.ok(pages.get('/docs')!.includes(`<li><a href="${p}">`), `/docs does not list ${p}`);
});

test('every diagram is drawn (npm run build:diagrams)', () => {
  const used = new Set([...pages.values()].flatMap((h) => [...h.matchAll(/src="(\/docs\/diagrams\/[^"]+)"/g)].map((m) => m[1])));
  for (const d of used) assert.ok(diagramFile(d), `${d} is missing`);
  assert.equal(readdirSync(new URL('../docs/diagrams/', import.meta.url)).length, used.size, 'left-over diagrams');
});

test('links in the Markdown lead to pages, or to GitHub', () => {
  assert.equal(resolveLink('06-proof-of-thought.md#settlement', 'docs/guide/01-overview.md'), '/docs/proof-of-thought#settlement');
  assert.equal(resolveLink('../ROADMAP.md', 'docs/guide/01-overview.md'), '/roadmap');
  assert.equal(resolveLink('../CLOUD.md#x', 'docs/guide/01-overview.md'), 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/CLOUD.md#x');
  assert.match(renderMarkdown('# 3. A `b` c\n\n## Same\n\n## Same\n\n```ts\n<b>\n```', 'docs/x.md').html, /<h1 id="3-a-b-c">A <code>b<\/code> c<\/h1>[\s\S]*id="same"[\s\S]*id="same-1"[\s\S]*&lt;b&gt;/);
});
