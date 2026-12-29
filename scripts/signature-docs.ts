// Keeps the docs and the fixed texts of the website in step with PARAMS.falcon.
// Usage: npm run build:signatures   (after changing fromHeight or untilHeight; a test fails until it is run)
//
// While Falcon is not scheduled nothing is added. Otherwise every document that mentions ML-DSA gets a note
// under its title, and every "always ML-DSA-87" sentence on the site gets its exception. The words name the
// block, so they are right before and after it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { NOT_SCHEDULED, PARAMS } from '../src/core/params.ts';

const root = new URL('..', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
type Plan = { fromHeight: number; untilHeight: number };

/** Records of what was true on their date. */
const HISTORY = ['docs/AUDIT-2026-12-28.md', 'docs/SECURITY-REVIEW.md'];

/** Sentences that say every signature is ML-DSA-87, outside the markdown docs. */
export const CLAIMS: [path: string, sentence: string][] = [
  ['website/index.html', 'for every key, transaction, and block instead of elliptic curves.'],
  ['website/index.html', 'Every signature is still ML-DSA-87 and still checked before a block is accepted.'],
  ['website/public/llms.txt', 'Every account, transaction and block is signed with ML-DSA-87 (NIST FIPS 204).'],
  ['website/src/data/cogitaData.ts', 'with crypto-agile algorithm tags for future upgrades.'],
  ['website/src/data/cogitaData.ts', 'Every signature is still ML-DSA-87 and still checked before a block is accepted.'],
  ['website/src/components/ManifestoSection.tsx', 'on every key, every transaction and every block since block zero.'],
  ['website/src/components/PostQuantumSection.tsx', 'Every key, transaction and block is signed with ML-DSA-87, the strongest parameter set of NIST FIPS 204.'],
  ['src/node/public/index.html', 'Every key, transaction and block is signed with ML-DSA-87 (NIST FIPS 204).'],
  ['src/node/public/mine.html', 'every key and signature uses ML-DSA-87 (NIST FIPS 204).'],
  ['src/node/public/scan.html', 'Every block and transaction carries an ML-DSA-87 signature, the post-quantum standard NIST FIPS 204.'],
];

const START = '<!-- signature note: npm run build:signatures -->';
const END = '<!-- end of signature note -->';
const NOTE = new RegExp(`\\n${START}[\\s\\S]*?${END}\\n`, 'g');
const EXCEPTION = / One exception: hosted mining keys [^.]*\./y;

const at = (height: number) => height.toLocaleString('en-US');

function note({ fromHeight, untilHeight }: Plan): string {
  const body = untilHeight >= NOT_SCHEDULED
    ? `**Mining signatures move to Falcon-1024 from block ${at(fromHeight)}.** New hosted mining keys then sign with 1,280 bytes instead of 4,627. Accounts, payments and blocks stay on ML-DSA-87, and so do older mining keys until they are renewed. Where this page says that every signature is ML-DSA-87, these mining keys are the exception. If we meet problems, mining goes back to ML-DSA-87.`
    : `**Mining signatures are ML-DSA-87 only after block ${at(untilHeight)}.** From block ${at(fromHeight)} to that block, hosted mining keys could use Falcon-1024. Those blocks stay valid. Accounts, payments and blocks were always signed with ML-DSA-87.`;
  return `\n${START}\n> ${body}\n${END}\n`;
}

const exception = ({ fromHeight, untilHeight }: Plan): string =>
  untilHeight >= NOT_SCHEDULED ? ` One exception: hosted mining keys can use Falcon-1024 from block ${at(fromHeight)}.` : ` One exception: hosted mining keys could use Falcon-1024 from block ${at(fromHeight)} to ${at(untilHeight)}.`;

export function documents(): string[] {
  const md = (dir: string) => readdirSync(new URL(dir, root)).filter((f) => f.endsWith('.md')).map((f) => dir + f);
  return ['README.md', ...md('docs/'), ...md('docs/guide/')].filter((p) => !HISTORY.includes(p) && /ML-DSA/.test(read(p).replace(NOTE, '')));
}

/** Path → full text, as it must be for `plan`. `source` lets a test start from other texts than the saved ones. */
export function render(plan: Plan = PARAMS.falcon, source: (path: string) => string = read): Record<string, string> {
  const on = plan.fromHeight < NOT_SCHEDULED;
  const out: Record<string, string> = {};
  for (const path of documents()) {
    const text = source(path).replace(NOTE, '');
    const title = /^##? .*\n/m.exec(text);
    if (!title) throw new Error(`${path} has no title to put the note under`);
    const end = title.index + title[0].length;
    out[path] = on ? text.slice(0, end) + note(plan) + text.slice(end) : text;
  }
  for (const [path, sentence] of CLAIMS) {
    const text = out[path] ?? source(path);
    const i = text.indexOf(sentence);
    if (i < 0 || text.indexOf(sentence, i + 1) >= 0) throw new Error(`${path} must say once: "${sentence}"`);
    const end = i + sentence.length;
    EXCEPTION.lastIndex = end;
    out[path] = text.slice(0, end) + (on ? exception(plan) : '') + text.slice(EXCEPTION.test(text) ? EXCEPTION.lastIndex : end);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let changed = 0;
  for (const [path, text] of Object.entries(render())) if (read(path) !== text) {
    writeFileSync(new URL(path, root), text);
    console.log(`updated ${path}`);
    changed++;
  }
  console.log(changed ? 'Now rebuild the website (website: npm run build) and docs/Cogita-Whitepaper.pdf (scripts/whitepaper-pdf.cjs).' : 'everything was up to date');
}
