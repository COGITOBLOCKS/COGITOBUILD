// Renders the no-WebGL / pre-JS poster of the lattice mind from the running site.
// Usage: node scripts/poster.cjs http://127.0.0.1:7777/ public/brand/lattice-poster.png
const { chromium } = require('playwright');
(async () => {
  const [, , url, out] = process.argv;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1200, height: 1200 }, deviceScaleFactor: 1 });
  await p.goto(url + '#lattice-poster', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1500);
  await p.addStyleTag({ content: 'html,body{background:transparent!important} body>*:not(#root),#root>*:not(canvas){visibility:hidden!important}' });
  await p.waitForTimeout(300);
  await p.screenshot({ path: out, omitBackground: true });
  await b.close();
})();
