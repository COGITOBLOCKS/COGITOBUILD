// After `vite build` and `vite build --ssr`, write the rendered homepage into dist/index.html, and the static
// /useful-work page into dist/useful-work.html (same stylesheet, no script).
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { render, renderUsefulWork } = await import(pathToFileURL(join(root, 'dist-ssr/entry-server.js')).href);
const file = join(root, 'dist/index.html');
const html = readFileSync(file, 'utf8');
const body = render();
if (!html.includes('<div id="root"></div>')) throw new Error('dist/index.html has no empty #root');
writeFileSync(file, html.replace('<div id="root"></div>', `<div id="root">${body}</div>`));
console.log(`prerendered ${(body.length / 1024).toFixed(1)} KB of HTML into dist/index.html`);

const styles = [...html.matchAll(/<link rel="stylesheet"[^>]*>/g)].map((m) => m[0]);
if (!styles.length) throw new Error('dist/index.html links no stylesheet');
const uw = readFileSync(join(root, 'useful-work.html'), 'utf8').replace('<!--styles-->', styles.join('\n    ')).replace('<!--page-->', renderUsefulWork());
writeFileSync(join(root, 'dist/useful-work.html'), uw);
console.log(`prerendered ${(uw.length / 1024).toFixed(1)} KB of HTML into dist/useful-work.html (no script)`);
rmSync(join(root, 'dist-ssr'), { recursive: true, force: true });
