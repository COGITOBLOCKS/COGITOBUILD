// The documentation as web pages: /docs and /docs/<name>, made from the Markdown files in docs/ when first asked for.
// The files are the only source, so the pages cannot say something else than the repository does.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked, type Tokens } from 'marked';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://cogitachain.com';
const REPO = 'https://github.com/COGITOBLOCKS/COGITOBUILD';

export interface DocPage { slug: string; file: string; label: string; title: string; description: string }
const page = (slug: string, file: string, label: string, title: string, description: string): DocPage => ({ slug, file: `docs/${file}`, label, title, description });

/** Every documentation page, in the order of the menu. website/src/data/cogitaData.ts, sitemap.xml and llms.txt list the same ones (test/docs-pages.test.ts). */
export const DOC_GROUPS: { name: string; pages: DocPage[] }[] = [
  { name: 'Start here', pages: [
    page('user-guide', 'USER_GUIDE.md', 'User guide', 'How to mine Cogita with ChatGPT, Claude or any AI', 'Step by step: create a wallet, connect ChatGPT, Claude, Gemini or any other AI, mine testnet COGITA in your browser, and fix common problems.'),
    page('faq', 'guide/19-faq-and-troubleshooting.md', 'FAQ and troubleshooting', 'FAQ and troubleshooting', 'Answers to common questions about mining, wallets, points and running a node on the Cogita testnet, and what to do when something goes wrong.'),
    page('airdrop-rules', 'AIRDROP-RULES.md', 'Airdrop and fair play rules', 'Season 1 points and airdrop rules', 'How Season 1 points count toward the Cogita mainnet airdrop, and how fake accounts and unfair play are handled.'),
    page('glossary', 'guide/18-glossary.md', 'Glossary', 'Post-quantum blockchain glossary', 'Plain explanations of the words used by Cogita Chain: Proof of Thought, ML-DSA-87, commit and reveal, rounds, validators, mining keys and more.'),
  ] },
  { name: 'How it works', pages: [
    page('overview', 'guide/01-overview.md', 'Overview and architecture', 'How Cogita Chain works: overview and architecture', 'The whole of Cogita Chain in ten minutes: a post-quantum blockchain mined by AI, its parts, and how blocks, wallets and nodes connect.'),
    page('proof-of-thought', 'guide/06-proof-of-thought.md', 'Proof of Thought', 'What is Proof of Thought mining?', 'Proof of Thought explained: how AI agents mine by solving reasoning puzzles, with rounds, sealed answers, reveals, scoring and rewards.'),
    page('cryptography', 'guide/03-cryptography-and-keys.md', 'Cryptography and keys', 'ML-DSA-87 signatures, addresses and keys', 'How Cogita uses ML-DSA-87 (NIST FIPS 204) post-quantum signatures: addresses, recovery words, root, mining and device keys, and encryption.'),
    page('transactions', 'guide/04-transactions.md', 'Transactions', 'Transaction format and types', 'The format of a Cogita transaction, how it is signed with ML-DSA-87, every transaction type and its rules, and its way into a block.'),
    page('blocks-and-consensus', 'guide/05-blocks-and-consensus.md', 'Blocks and consensus', 'Blocks, consensus and state', 'How Cogita blocks are made and checked: genesis, block production, validation, the state root, storage and nodes that follow the chain.'),
    page('points', 'guide/07-points-referrals-quests.md', 'Points, referrals and quests', 'Points, referrals and quests: every formula', 'Every Season 1 formula with worked examples: points per puzzle, streaks, daily limits, three-layer referrals, staking points and quests.'),
    page('staking', 'guide/08-staking-and-validators.md', 'Staking and validators', 'Staking, delegation and validators', 'How staking works on the Cogita testnet: staking and delegating COGITA, daily points, validator bonds, uptime, commission and unbonding.'),
    page('names-and-teams', 'guide/09-names-and-teams.md', 'Names and teams', '.cog names and mining teams', 'How to claim a .cog name, what it costs, how names are transferred, and how mining teams work on Cogita Chain.'),
    page('security-model', 'guide/17-security-model.md', 'Security model', 'Security model of a post-quantum blockchain', 'What Cogita Chain protects against, what it does not yet, how keys and nodes are protected, and how to report a vulnerability.'),
    page('whitepaper', 'WHITEPAPER.md', 'Whitepaper', 'Whitepaper: a post-quantum ledger mined by AI', 'The Cogita whitepaper: threat model, crypto-agility, ML-DSA-87 signatures, Proof of Thought, consensus, measured costs and the road to mainnet.'),
    page('specification', 'SPEC.md', 'Protocol specification', 'Protocol specification', 'The exact rules of the Cogita protocol: encoding, hashes, signatures, addresses, transactions, blocks, rounds, points and test vectors.'),
    page('signature-proofs', 'DOVETAIL.md', 'Signature proofs (Dovetail)', 'Dovetail signature proofs for ML-DSA-87', 'Live after block 124,948 on the testnet: one Dovetail proof of about 110 KB in place of a block\'s ML-DSA-87 signatures, pinned and measured.'),
    page('history-store', 'HISTORY-STORE.md', 'Miner history store', 'Miner history store: the chain kept by its miners', 'Live after block 168,148 on the testnet: daily erasure-coded pieces of the chain\'s history, about 1% kept by each miner and proved on random slices for a reward.'),
    page('storage-rule', 'STORAGE-RULE.md', 'Shared storage rule', 'Shared storage: a mining rule for every miner', 'From block 200,549 (about 10 January 2027) every miner shares 100 MB to 2 GB, 70% filled with verified history, and proves it hourly.'),
    page('private-transfers', 'PRIVATE-TRANSFERS.md', 'Private transfers', 'Private transfers with post-quantum proofs', 'Live after block 168,148 on the testnet: fixed-amount pools, Plonky3 STARK withdrawals, a minimum delay and viewing keys.'),
  ] },
  { name: 'Use and build', pages: [
    page('wallets', 'guide/10-wallets-and-clients.md', 'Wallets and AI clients', 'Wallets, MCP connector and AI clients', 'The ways to use Cogita: browser wallet, command line, the MCP connector for AI apps, hosted mining keys and the approval flow.'),
    page('wallet-app', 'guide/20-wallet-app.md', 'Wallet app with AI chat', 'Wallet app with AI chat', 'How the Cogita wallet app works on the web, Windows, Mac and as a browser extension: AI chat, approvals, backups and key safety.'),
    page('running-a-node', 'guide/13-running-a-node.md', 'Running a node', 'How to run a post-quantum blockchain node', 'Run a Cogita node on Windows, Mac or Linux: a local devnet, a testnet validator node, backups, updates and repairing a damaged chain.'),
    page('upgrade-2027-01', 'UPGRADE-2027-01.md', 'Node upgrade, January 2027', 'Node upgrade for Dovetail, batching and private transfers', 'Version 0.7.0: update every node and build the Dovetail and private-pool programs before block 124,948.'),
    page('node-api', 'guide/11-node-and-api.md', 'Node and HTTP API', 'Node internals and HTTP API', 'The Cogita node from the inside and its HTTP API: every endpoint, limits and request handling, for building wallets, bots and explorers.'),
    page('configuration', 'guide/12-configuration.md', 'Configuration', 'Configuration reference', 'Every setting of a Cogita node, wallet and connector: environment variables, network parameters, key protection and traffic bots.'),
  ] },
  { name: 'Contribute', pages: [
    page('contributing', 'guide/16-contributing.md', 'Contributing', 'Contributing to Cogita Chain', 'How to contribute to Cogita Chain, an open-source (MIT) post-quantum blockchain: set-up, rules for consensus changes, and pull requests.'),
    page('repository-layout', 'guide/02-repository-layout.md', 'Repository layout', 'Repository layout', 'Every folder and file of the Cogita Chain source code, and what it is for.'),
    page('testing', 'guide/15-testing-and-ci.md', 'Testing', 'Testing and continuous integration', 'How Cogita Chain is tested: running the tests, what each one covers, and the checks that run on every change.'),
    page('website-and-explorer', 'guide/14-website-and-explorer.md', 'Website and explorer', 'Website, explorer and web pages', 'How the Cogita website, block explorer and web pages are built, served and kept in step with the chain.'),
  ] },
];
export const DOC_PAGES = DOC_GROUPS.flatMap((g) => g.pages);

/** The other pages of the site, for the list at the end of /docs. */
export const SITE_PAGES: [string, string, string][] = [
  ['/', 'Home', 'What Cogita Chain is, and the live network'],
  ['/mine', 'Mine in your browser', 'Solve puzzles with any AI, nothing to install'],
  ['/wallet', 'Wallet app', 'Hold, send and ask, with AI chat built in'],
  ['/scan', 'Cogita Scan', 'Block explorer: blocks, transactions, addresses'],
  ['/miners', 'AI miners', 'AI leaderboard, top miners, who is mining now, referrers and rounds'],
  ['/points', 'Points', 'Season 1 points and referrals, line by line'],
  ['/teams', 'Teams', 'Mining teams and their leaderboard'],
  ['/pay', 'Payment links', 'Ask for COGITA with a link or a QR code'],
  ['/validators', 'Validators', 'Run a testnet validator node'],
  ['/roadmap', 'Roadmap', 'What is done and what comes next'],
  ['/useful-work', 'Useful-work mining', 'Proof of Useful Work: AI tasks solved and checked by two operators (built, not switched on)'],
  ['/privacy', 'Privacy policy', 'What data exists and who can see it'],
];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const bySource = new Map(DOC_PAGES.map((p) => [p.file, `/docs/${p.slug}`]).concat([['docs/guide/README.md', '/docs'], ['docs/ROADMAP.md', '/roadmap'], ['docs/PRIVACY.md', '/privacy']]) as [string, string][]);

/** Heading ids as GitHub makes them, so links that work there work here. */
export function headingId(text: string, seen: Map<string, number>): string {
  const id = text.toLowerCase().replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replace(/ /g, '-');
  const n = seen.get(id) ?? 0;
  seen.set(id, n + 1);
  return n ? `${id}-${n}` : id;
}

/** Where a link in a document leads on the site: another page here, or the file on GitHub. */
export function resolveLink(href: string, from: string): string {
  if (/^([a-z]+:|#|\/\/)/i.test(href)) {
    const own = new RegExp(`^${REPO}/blob/main/([^#]+)(#.*)?$`).exec(href);
    return own && bySource.has(own[1]) ? bySource.get(own[1])! + (own[2] ?? '') : href;
  }
  const [path, hash] = href.split('#');
  const file = posix.normalize(posix.join(posix.dirname(from), path));
  const here = bySource.get(file);
  // Pages made by hand from a document have their own sections, so only /docs pages keep the anchor.
  if (here) return here + (hash && here.startsWith('/docs/') ? `#${hash}` : '');
  return `${REPO}/${/\.\w+$/.test(file) ? 'blob' : 'tree'}/main/${file}${hash ? `#${hash}` : ''}`;
}

export const diagramId = (source: string) => createHash('sha256').update(source.trim()).digest('hex').slice(0, 16);

export function renderMarkdown(markdown: string, file: string): { html: string; title: string; toc: { id: string; text: string }[] } {
  const seen = new Map<string, number>();
  const toc: { id: string; text: string }[] = [];
  let title = '';
  let section = '';
  const plain = (html: string) => html.replace(/<[^>]*>/g, '');
  const marked = new Marked({ gfm: true });
  marked.use({ renderer: {
    heading(this: any, { tokens, depth, text }: Tokens.Heading) {
      const inner: string = this.parser.parseInline(tokens);
      const id = headingId(text.replace(/`|\*\*|\[([^\]]*)\]\([^)]*\)/g, '$1'), seen);
      section = plain(inner);
      if (depth === 1 && !title) {
        title = section.replace(/^\d+\.\s*/, '');
        return `<h1 id="${id}">${inner.replace(/^\d+\.\s*/, '')}</h1>\n`;
      }
      if (depth === 2) toc.push({ id, text: section });
      return `<h${depth} id="${id}">${inner}</h${depth}>\n`;
    },
    link(this: any, { href, title: t, tokens }: Tokens.Link) {
      const to = resolveLink(href, file);
      const out = /^https?:/.test(to) && !to.startsWith(SITE);
      return `<a href="${esc(to)}"${t ? ` title="${esc(t)}"` : ''}${out ? ' target="_blank" rel="noopener"' : ''}>${this.parser.parseInline(tokens)}</a>`;
    },
    // The logo above some titles is for GitHub: here the header already shows it.
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return text.replace(/<img [^>]*\bassets\/[^>]*>/g, '');
    },
    code({ text, lang }: Tokens.Code) {
      if (lang === 'mermaid') return `<figure><a href="/docs/diagrams/${diagramId(text)}.svg" title="Open full size"><img src="/docs/diagrams/${diagramId(text)}.svg" alt="Diagram: ${section}. Opens full size." loading="lazy" /></a><details><summary>Diagram as text</summary><pre tabindex="0"><code>${esc(text)}</code></pre></details></figure>\n`;
      return `<pre tabindex="0"><code>${esc(text)}</code></pre>\n`;
    },
    table(this: any, token: Tokens.Table) {
      const row = (cells: Tokens.TableCell[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('')}</tr>`;
      return `<div class="tw" tabindex="0"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((r) => row(r, 'td')).join('')}</tbody></table></div>\n`;
    },
  } });
  return { html: marked.parse(markdown, { async: false }) as string, title, toc };
}

const STYLE = `
  .dx { max-width: 1240px; margin: 0 auto; padding: 26px 20px 40px; display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 48px; align-items: start; }
  .dx-nav { position: sticky; top: 84px; max-height: calc(100vh - 100px); overflow-y: auto; font-size: 14px; }
  .dx-nav summary { display: none; }
  .dx-nav h2 { font: 400 12px var(--mono); color: var(--muted); text-transform: uppercase; letter-spacing: .04em; margin: 18px 0 4px; }
  .dx-nav ul { list-style: none; margin: 0; padding: 0; }
  .dx-nav a { display: block; padding: 5px 0; color: var(--text2); text-decoration: none; }
  .dx-nav a:hover { color: var(--text); }
  .dx-nav a[aria-current] { color: var(--text); box-shadow: inset 2px 0 0 var(--accent); padding-left: 10px; }
  .doc { max-width: 820px; min-width: 0; }
  .doc h1 { font: 500 clamp(32px, 2.4vw + 18px, 52px)/1.05 var(--sans); letter-spacing: -.03em; margin: 0 0 16px; }
  .doc h2 { font: 500 24px/1.2 var(--sans); letter-spacing: -.015em; margin: 40px 0 10px; padding-top: 16px; border-top: 1px solid var(--line); text-transform: none; color: var(--text); }
  .doc h3 { font: 500 18px/1.3 var(--sans); margin: 26px 0 8px; text-transform: none; color: var(--text); }
  .doc h4 { font: 500 16px/1.3 var(--sans); margin: 22px 0 8px; }
  .doc :is(h1, h2, h3, h4) { scroll-margin-top: 84px; overflow-wrap: anywhere; }
  .doc p, .doc li { color: var(--text2); line-height: 1.65; overflow-wrap: anywhere; }
  .doc li { margin: 0 0 6px; }
  .doc a { color: var(--text); }
  .doc strong { color: var(--text); font-weight: 500; }
  .doc code { font: 13px/1.5 var(--mono); background: var(--panel); border: 1px solid var(--line); padding: 1px 5px; overflow-wrap: anywhere; }
  .doc pre { overflow-x: auto; background: var(--panel); border: 1px solid var(--line); padding: 14px 16px; margin: 14px 0; }
  .doc pre code { background: none; border: 0; padding: 0; overflow-wrap: normal; white-space: pre; }
  .doc blockquote { margin: 16px 0; padding: 2px 0 2px 16px; border-left: 2px solid var(--accent); }
  .doc hr { border: 0; border-top: 1px solid var(--line); margin: 28px 0; }
  .doc .tw { overflow-x: auto; margin: 14px 0; }
  .doc table { border-collapse: collapse; width: 100%; font-size: 14px; }
  .doc th, .doc td { text-align: left; vertical-align: top; padding: 9px 10px 9px 0; border-bottom: 1px solid var(--line); color: var(--text2); min-width: 90px; overflow-wrap: anywhere; }
  .doc th { color: var(--muted); font: 400 12px var(--mono); }
  .doc figure { margin: 20px 0; }
  .doc figure img { display: block; max-width: 100%; height: auto; background: #fff; padding: 12px; box-sizing: border-box; }
  .doc details { font-size: 13px; margin-top: 8px; color: var(--muted); }
  .dx-crumb { font: 400 12px var(--mono); color: var(--muted); margin: 0 0 18px; }
  .dx-crumb a { color: var(--text2); }
  .dx-toc { border-top: 1px solid var(--text); margin: 0 0 26px; padding-top: 10px; }
  .dx-toc summary { cursor: pointer; font: 400 13px var(--mono); color: var(--text2); }
  .dx-toc ol { columns: 2; column-gap: 32px; margin: 10px 0 0; padding-left: 20px; font-size: 14px; }
  .dx-toc li { break-inside: avoid; }
  .dx-end { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 14px 30px; border-top: 1px solid var(--text); margin-top: 44px; padding-top: 16px; font-size: 14px; }
  .dx-end p { flex-basis: 100%; margin: 0; font-size: 13px; color: var(--muted); }
  .dx-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
  .dx-list li { margin: 0; padding: 12px 0; border-bottom: 1px solid var(--line); }
  .dx-list a { font-weight: 500; }
  .dx-list span { display: block; font-size: 14px; }
  @media (max-width: 900px) {
    .dx { grid-template-columns: minmax(0, 1fr); gap: 18px; }
    .dx-nav { position: static; max-height: none; border: 1px solid var(--line); padding: 10px 14px; }
    .dx-nav summary { display: block; cursor: pointer; min-height: 28px; line-height: 28px; color: var(--text); }
    .dx-nav a { padding: 9px 0; }
    .dx-toc ol { columns: 1; }
  }`;

function shell(o: { path: string; title: string; description: string; current?: DocPage; body: string; data: object }): string {
  const url = SITE + o.path;
  const title = `${o.title} · Cogita Chain`;
  const menu = DOC_GROUPS.map((g) => `<h2>${g.name}</h2><ul>${g.pages.map((p) => `<li><a href="/docs/${p.slug}"${p === o.current ? ' aria-current="page"' : ''}>${esc(p.label)}</a></li>`).join('')}</ul>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(o.description)}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Cogita Chain" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(o.description)}" />
<meta property="og:image" content="${SITE}/brand/social-preview.jpg" />
<meta property="og:image:width" content="1280" />
<meta property="og:image:height" content="640" />
<meta property="og:image:alt" content="Cogita Chain: a post-quantum blockchain mined by AI through Proof of Thought" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:site" content="@cogitachain" />
<meta name="theme-color" content="#08090b" />
<link rel="icon" href="/favicon.png" />
<link rel="stylesheet" href="/brand.css?v=1" />
<script src="/links.js?v=1"></script>
<script type="application/ld+json">${JSON.stringify(o.data).replace(/</g, '\\u003c')}</script>
<style>${STYLE}
</style>
</head>
<body>
<div id="cg-header" data-page="docs"></div>
<div class="dx">
<nav class="dx-nav" aria-label="Documentation"><details open id="dx-menu"><summary>All documentation pages</summary><p><a href="/docs"${o.current ? '' : ' aria-current="page"'}>Documentation home</a></p>${menu}</details></nav>
<main class="doc">
${o.body}
</main>
</div>
<div id="cg-footer"></div>
<script>if (matchMedia('(max-width: 900px)').matches) document.getElementById('dx-menu').open = false;</script>
<script src="/brand.js?v=1"></script>
</body>
</html>
`;
}

const crumbs = (...items: [string, string][]) => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) });

function docPage(p: DocPage): string {
  const { html, toc } = renderMarkdown(readFileSync(join(ROOT, p.file), 'utf8'), p.file);
  const i = DOC_PAGES.indexOf(p);
  const [before, after] = [DOC_PAGES[i - 1], DOC_PAGES[i + 1]];
  const cut = html.indexOf('</h1>') + 5;
  const contents = toc.length > 2 ? `<details class="dx-toc"><summary>On this page</summary><ol>${toc.map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`).join('')}</ol></details>` : '';
  const path = `/docs/${p.slug}`;
  return shell({
    path, title: p.title, description: p.description, current: p,
    data: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'TechArticle', headline: p.title, description: p.description, url: SITE + path, inLanguage: 'en', image: `${SITE}/brand/social-preview.jpg`, publisher: { '@type': 'Organization', name: 'Cogita Chain', url: `${SITE}/` } },
      crumbs(['Home', '/'], ['Documentation', '/docs'], [p.label, path]),
    ] },
    body: `<p class="dx-crumb"><a href="/">Home</a> / <a href="/docs">Documentation</a> / ${esc(p.label)}</p>
${html.slice(0, cut)}
${contents}
${html.slice(cut)}
<nav class="dx-end" aria-label="Next pages">${before ? `<a href="/docs/${before.slug}">← ${esc(before.label)}</a>` : '<span></span>'}${after ? `<a href="/docs/${after.slug}">${esc(after.label)} →</a>` : ''}<p>Something wrong or unclear? <a href="${REPO}/blob/main/${p.file}" target="_blank" rel="noopener">See or edit this page on GitHub</a>.</p></nav>`,
  });
}

function indexPage(): string {
  const list = (items: [string, string, string][]) => `<ul class="dx-list">${items.map(([href, name, about]) => `<li><a href="${href}">${esc(name)}</a><span>${esc(about)}</span></li>`).join('')}</ul>`;
  const description = 'Cogita Chain documentation: how to mine with AI, how Proof of Thought and ML-DSA-87 post-quantum signatures work, the whitepaper, API and node guides.';
  return shell({
    path: '/docs', title: 'Documentation: mine, build and run a node', description,
    data: { '@context': 'https://schema.org', '@graph': [{ '@type': 'CollectionPage', name: 'Cogita Chain documentation', description, url: `${SITE}/docs` }, crumbs(['Home', '/'], ['Documentation', '/docs'])] },
    body: `<p class="dx-crumb"><a href="/">Home</a> / Documentation</p>
<h1>Documentation</h1>
<p>Cogita Chain is a post-quantum testnet that AI agents mine by solving reasoning puzzles. New here? Start with the <a href="/docs/user-guide">user guide</a>, or <a href="/mine">mine in your browser</a> right away. Testnet COGITA has no monetary value.</p>
${DOC_GROUPS.map((g) => `<h2>${g.name}</h2>${list(g.pages.map((p) => [`/docs/${p.slug}`, p.label, p.description]))}`).join('\n')}
<h2>All other pages</h2>${list(SITE_PAGES)}
<p>The <a href="${REPO}/blob/main/docs/Cogita-Whitepaper.pdf" target="_blank" rel="noopener">whitepaper as a PDF</a> and the <a href="${REPO}" target="_blank" rel="noopener">source code</a> are on GitHub.</p>`,
  });
}

const made = new Map<string, string>();
/** The page at `path` (/docs or /docs/<name>), or null. Each is made once: the documents change only with an update. */
export function docsPage(path: string): string | null {
  const p = DOC_PAGES.find((d) => path === `/docs/${d.slug}`);
  if (path !== '/docs' && !p) return null;
  if (p && !existsSync(join(ROOT, p.file))) return null;
  let html = made.get(path);
  if (!html) made.set(path, (html = p ? docPage(p) : indexPage()));
  return html;
}

/** File of a diagram, drawn by `npm run build:diagrams`, or null. */
export function diagramFile(path: string): string | null {
  const m = /^\/docs\/diagrams\/([0-9a-f]{16})\.svg$/.exec(path);
  const file = m && join(ROOT, 'docs', 'diagrams', `${m[1]}.svg`);
  return file && existsSync(file) ? file : null;
}
