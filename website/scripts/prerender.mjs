// After `vite build` and `vite build --ssr`, write the rendered homepage into dist/index.html.
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { render } = await import(pathToFileURL(join(root, 'dist-ssr/entry-server.js')).href);
const file = join(root, 'dist/index.html');
const html = readFileSync(file, 'utf8');
const body = render();
if (!html.includes('<div id="root"></div>')) throw new Error('dist/index.html has no empty #root');
writeFileSync(file, html.replace('<div id="root"></div>', `<div id="root">${body}</div>`));
rmSync(join(root, 'dist-ssr'), { recursive: true, force: true });
console.log(`prerendered ${(body.length / 1024).toFixed(1)} KB of HTML into dist/index.html`);
