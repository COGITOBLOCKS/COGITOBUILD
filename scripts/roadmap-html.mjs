// Regenerates the item lists on src/node/public/roadmap.html from docs/ROADMAP.md.
// Usage: node scripts/roadmap-html.mjs   (run after editing docs/ROADMAP.md)
// Only "## Section" headings with "- ✅ …" / "- 🚧 …" items are rendered; prose sections are skipped.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const md = readFileSync(new URL('docs/ROADMAP.md', root), 'utf8');
const pagePath = new URL('src/node/public/roadmap.html', root);
const page = readFileSync(pagePath, 'utf8');

const OK = '<svg class="ic ok" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="M6.5 12.5l3.6 3.6 7.4-8"/></svg>';
const WIP = '<svg class="ic wip" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Zm9 4.9v-3l-2.5-.6a7 7 0 0 0-.7-1.7l1.3-2.2-2.1-2.1-2.2 1.3a7 7 0 0 0-1.7-.7L12.5 2h-3l-.6 2.5a7 7 0 0 0-1.7.7L5 3.9 2.9 6l1.3 2.2a7 7 0 0 0-.7 1.7L1 10.5v3l2.5.6c.2.6.4 1.2.7 1.7L2.9 18 5 20.1l2.2-1.3c.5.3 1.1.5 1.7.7l.6 2.5h3l.6-2.5c.6-.2 1.2-.4 1.7-.7l2.2 1.3 2.1-2.1-1.3-2.2c.3-.5.5-1.1.7-1.7Z"/></svg>';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

const sections = [];
let cur = null;
for (const line of md.split('\n')) {
  const h = /^## (.+)$/.exec(line);
  if (h) { cur = { title: h[1].trim(), items: [] }; sections.push(cur); continue; }
  const it = /^- (✅|🚧) (.+)$/u.exec(line);
  if (it && cur) cur.items.push({ done: it[1] === '✅', text: it[2].trim() });
}

const html = sections
  .filter((s) => s.items.length)
  .map((s) => {
    const done = s.items.filter((i) => i.done).length;
    const lis = s.items
      .map((i) => `<li class="${i.done ? 'done' : 'wip'}">${i.done ? OK : WIP}<span>${esc(i.text)}</span><em>${i.done ? 'Done' : 'In progress'}</em></li>`)
      .join('\n');
    return `<section class="rm"><h2>${esc(s.title)} <span class="cnt">${done}/${s.items.length} done</span></h2><ul>\n${lis}\n</ul></section>`;
  })
  .join('\n');

// The marker comment's wording changes after the first run, so find it by its start.
const START = '<!-- Generated from docs/ROADMAP.md.';
const MARKER = '<!-- Generated from docs/ROADMAP.md. Edit the markdown, then run: node scripts/roadmap-html.mjs. -->';
const END = '\n<p class="src">';
const a = page.indexOf(START);
const b = page.indexOf(END, a);
if (a < 0 || b < 0) throw new Error('roadmap.html is missing the generated-block markers');
writeFileSync(pagePath, `${page.slice(0, a)}${MARKER}\n${html}\n${page.slice(b)}`);
console.log(`roadmap.html: ${sections.filter((s) => s.items.length).length} sections, ${sections.reduce((n, s) => n + s.items.length, 0)} items`);
