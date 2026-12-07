// Renders docs/WHITEPAPER.md to docs/Cogita-Whitepaper.pdf (branded, A4, page numbers).
// Needs pandoc and Playwright with Chromium. Usage: node scripts/whitepaper-pdf.cjs .
(async()=>{
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const repo = process.argv[2];
let md = readFileSync(`${repo}/docs/WHITEPAPER.md`, 'utf8');
// Version and date come from the markdown's "*Whitepaper vX.Y · <date> · …*" line.
const vm = /^\*Whitepaper (v[\d.]+) · ([^·*]+)/m.exec(md);
const VER = vm ? vm[1] : 'v?';
const DATE = vm ? vm[2].trim() : '';
// drop the markdown title + contents list; the cover page and PDF replace them
md = md.replace(/^# .*\n/, '').replace(/^\*Whitepaper v\d+\.\d+.*\n/m, '').replace(/^\*Cogito, ergo sum.\*\n/m, '').replace(/## Contents[\s\S]*?\n---\n/, '');
const body = execFileSync('pandoc', ['-f', 'gfm', '-t', 'html5'], { input: md }).toString()
  .replace(/<a href="#[^"]*">([^<]*)<\/a>/g, '$1');
const logo = readFileSync(`${repo}/assets/cogita-mark.png`).toString('base64');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 22mm 20mm 20mm 20mm; }
body { font-family: 'DejaVu Sans', 'Helvetica', sans-serif; font-size: 11pt; line-height: 1.5; color: #1a1a1a; }
h1, h2, h3 { color: #CF0348; line-height: 1.25; }
h2 { font-size: 16pt; margin-top: 1.4em; border-bottom: 1.5px solid #CF0348; padding-bottom: 3px; page-break-after: avoid; }
h3 { font-size: 12.5pt; page-break-after: avoid; }
hr { display: none; }
p, li { orphans: 3; widows: 3; }
blockquote { border-left: 4px solid #CF0348; background: #fdf0f4; margin: 1em 0; padding: 6px 12px; }
table { border-collapse: collapse; width: 100%; font-size: 9.5pt; margin: 0.8em 0; page-break-inside: avoid; }
th { background: #CF0348; color: #fff; text-align: left; }
th, td { border: 1px solid #e3c5cf; padding: 4px 6px; vertical-align: top; }
tr:nth-child(even) td { background: #fbf5f7; }
code { font-family: 'DejaVu Sans Mono', monospace; font-size: 9pt; background: #f4f4f4; padding: 0 2px; word-break: break-all; }
pre { background: #f6f6f6; border: 1px solid #e6e6e6; padding: 8px; font-size: 7.4pt; white-space: pre; overflow: hidden; page-break-inside: avoid; }
pre code { background: none; word-break: normal; }
a { color: #a1023a; word-break: break-all; }
.cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; page-break-after: always; }
.cover img { width: 150px; }
.cover h1 { font-size: 30pt; margin: 18px 0 6px; }
.cover .sub { font-size: 14pt; color: #444; }
.cover .meta { margin-top: 28px; color: #666; font-size: 10.5pt; }
.cover .motto { margin-top: 40px; font-style: italic; color: #CF0348; }
</style></head><body>
<div class="cover"><img src="data:image/png;base64,${logo}"><h1>Cogita</h1>
<div class="sub">A post-quantum ledger mined by thinking machines</div>
<div class="meta">Whitepaper ${VER} · ${DATE}<br>Testnet <code>cogito-testnet-1</code> · ML-DSA-87 (FIPS 204)<br>github.com/COGITOBLOCKS/COGITOBUILD</div>
<div class="motto">Cogito, ergo sum.</div></div>
${body}</body></html>`;

const b = await chromium.launch(); const p = await b.newPage();
await p.setContent(html, { waitUntil: 'load' });
await p.pdf({ path: `${repo}/docs/Cogita-Whitepaper.pdf`, format: 'A4', displayHeaderFooter: true, printBackground: true,
  margin: { top: '22mm', bottom: '20mm', left: '20mm', right: '20mm' },
  headerTemplate: '<div style="font-size:8px;width:100%;padding:0 20mm;color:#CF0348;text-align:right;font-family:sans-serif">Cogita Whitepaper ' + VER + '</div>',
  footerTemplate: '<div style="font-size:9px;width:100%;text-align:center;color:#666;font-family:sans-serif"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
await b.close();
})();
