#!/usr/bin/env -S npx tsx
// Sybil report: groups point-earning accounts that are probably run by the same person, for review
// before the airdrop (docs/AIRDROP-RULES.md). It only reads: it changes no state and sends nothing.
//
//   COGITO_DATA=<node data folder> npx tsx src/tools/sybil-report.ts [--out <folder>]
//   On the cloud server:  sudo cogito sybil-report
//
// It replays <data>/blocks.jsonl with the node's own code (so points match the node exactly) and links
// two accounts when one of these holds (each link is a SIGNAL for a person to review, not a verdict):
//
//   funder      the first COGITA an account received came from another ordinary account (not the faucet
//               or a genesis allocation), so whoever funded several point earners is a likely operator
//   collector   both accounts sent COGITA to the same ordinary account, which received from at least
//               COLLECTOR_MIN point earners (where farmed coins are gathered)
//   transfer    the two accounts sent COGITA to each other (in either direction) at least TRANSFER_MIN times
//   referral    one named the other as referrer AND they are also linked by another signal
//   timing      in at least TIMING_MIN_SHARED rounds both committed, and in at least TIMING_RATIO of those
//               their commits were signed within TIMING_MS of each other with the same (non-empty) agent name: one
//               script driving several accounts
//
// Linked accounts are merged into clusters (union-find). Every cluster lists its members, their points
// and the evidence for each link. Output: <out>/sybil-<date>.json and .md (default out: <data>/reports).
// It contains addresses and on-chain facts only: no IP addresses or other personal data.

import { DISCARD_BLOCKS } from '../core/block-store.ts';
import '../core/native-sha3.ts'; // OpenSSL SHA3-256: same hashes, much faster replay
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Chain, type Block, type Genesis } from '../core/chain.ts';
import type { Tx } from '../core/tx.ts';
import { PARAMS } from '../core/params.ts';
import { salvage } from '../node/block-file.ts';
import { chainForm, FORMS } from '../node/open-chain.ts';
import { readSlim } from '../node/slim-file.ts';

const DATA = process.env.COGITO_DATA ?? join(process.cwd(), 'data');
const args = process.argv.slice(2);
const OUT = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(DATA, 'reports'));
const num = (k: string, d: number) => (process.env[k] !== undefined && Number.isFinite(Number(process.env[k])) ? Number(process.env[k]) : d);
const COLLECTOR_MIN = num('SYBIL_COLLECTOR_MIN', 3);
const TRANSFER_MIN = num('SYBIL_TRANSFER_MIN', 2);
const TIMING_MS = num('SYBIL_TIMING_MS', 2000);
const TIMING_MIN_SHARED = num('SYBIL_TIMING_MIN_SHARED', 20);
const TIMING_RATIO = num('SYBIL_TIMING_RATIO', 0.8);
const UNIT = 10 ** PARAMS.decimals;

const genesisFile = join(DATA, 'genesis.json');
const form = chainForm(DATA);
const blocksFile = join(DATA, FORMS[form]);
if (!existsSync(genesisFile) || !existsSync(blocksFile)) {
  console.error(`No chain in ${DATA} (needs genesis.json and blocks.jsonl, blocks.cog or blocks.slim). Set COGITO_DATA.`);
  process.exit(1);
}
const genesis = JSON.parse(readFileSync(genesisFile, 'utf8')) as Genesis;
const chain = new Chain(genesis, DISCARD_BLOCKS);

// Infrastructure that funds many people for good reasons: never counted as a shared operator.
const infra = new Set<string>([...genesis.allocations.map((a) => a.address), ...genesis.validators.map((v) => v.address)]);

// ---- raw evidence, gathered while the chain replays ----
const firstFunder = new Map<string, { from: string; height: number }>(); // first incoming transfer
const sentTo = new Map<string, Map<string, number>>(); // from -> to -> count
const referrerOf = new Map<string, string>();
// round -> account -> { signed-at timestamp, agent name }
const commits = new Map<number, Map<string, { ts: number; agent: string }>>();

function noteTx(tx: Tx, height: number) {
  const p = tx.payload;
  if (p.type === 'transfer' && p.to !== tx.from) {
    if (!firstFunder.has(p.to)) firstFunder.set(p.to, { from: tx.from, height });
    const m = sentTo.get(tx.from) ?? new Map<string, number>();
    m.set(p.to, (m.get(p.to) ?? 0) + 1);
    sentTo.set(tx.from, m);
  } else if (p.type === 'set_referrer') {
    referrerOf.set(tx.from, p.referrer);
  } else if (p.type === 'commit') {
    const r = commits.get(p.round) ?? new Map();
    const agent = p.agent ? [p.agent.model, p.agent.client].filter(Boolean).join(' / ') : '';
    r.set(tx.from, { ts: tx.timestamp, agent });
    commits.set(p.round, r);
  } else if (p.type === 'reveal' && p.next && height > PARAMS.upgrade.fromHeight) {
    const r = commits.get(p.round + 1) ?? new Map();
    r.set(tx.from, { ts: tx.timestamp, agent: p.next.agent ? [p.next.agent.model, p.next.agent.client].filter(Boolean).join(' / ') : '' });
    commits.set(p.round + 1, r);
  }
}

const t0 = Date.now();
let height = 0;
function* savedBlocks(): Generator<Block> {
  if (form === 'slim') yield* readSlim(blocksFile);
  else for (const line of salvage(blocksFile)) yield JSON.parse(line) as Block;
}
for (const b of savedBlocks()) {
  // The node checked these blocks in full when it wrote them: skip the costly signature and state-root
  // checks except on every 1000th block (as the node does when it re-loads; see server.ts).
  chain.applyBlock(b, Date.now(), { atomic: false, trusted: b.height % 1000 !== 0, signaturesChecked: form === 'slim' });
  for (const tx of b.txs) noteTx(tx, b.height);
  height = b.height;
  if (height % 20000 === 0) console.error(`replayed ${height} blocks...`);
}
console.error(`replayed ${height} blocks in ${Math.round((Date.now() - t0) / 1000)} s`);

// ---- who is in scope: every account with points ----
const earners = new Map<string, number>();
for (const [a, s] of chain.miners) if (s.points > 0) earners.set(a, s.points);

// ---- links ----
type Link = { a: string; b: string; kind: string; detail: string };
const links: Link[] = [];
const link = (a: string, b: string, kind: string, detail: string) => { if (a !== b) links.push({ a, b, kind, detail }); };

// funder: an ordinary account that funded 1+ earners is linked to each of them (and so they join one cluster)
const fundedBy = new Map<string, string[]>();
for (const a of earners.keys()) {
  const f = firstFunder.get(a);
  if (f && !infra.has(f.from)) fundedBy.set(f.from, [...(fundedBy.get(f.from) ?? []), a]);
}
for (const [funder, kids] of fundedBy) for (const k of kids) link(funder, k, 'funder', `${short(funder)} sent ${short(k)} its first COGITA`);

// collector: ordinary accounts receiving from >= COLLECTOR_MIN earners
const receivedFrom = new Map<string, string[]>();
for (const a of earners.keys()) for (const to of sentTo.get(a)?.keys() ?? []) if (!infra.has(to)) receivedFrom.set(to, [...(receivedFrom.get(to) ?? []), a]);
for (const [to, from] of receivedFrom) if (from.length >= COLLECTOR_MIN) for (const f of from) link(f, to, 'collector', `${short(f)} sent COGITA to ${short(to)}, which received from ${from.length} point earners`);

// transfer: repeated transfers between two earners
for (const a of earners.keys()) for (const [to, n] of sentTo.get(a) ?? []) {
  const back = sentTo.get(to)?.get(a) ?? 0;
  if (earners.has(to) && a < to && n + back >= TRANSFER_MIN) link(a, to, 'transfer', `${n + back} transfers between them`);
}

// timing: commits signed within TIMING_MS of each other, same agent name, most rounds
const pair = new Map<string, { shared: number; close: number }>();
for (const r of commits.values()) {
  const list = [...r.entries()].filter(([a]) => earners.has(a)).sort((x, y) => x[1].ts - y[1].ts);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, ca] = list[i], [b, cb] = list[j];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      const s = pair.get(key) ?? { shared: 0, close: 0 };
      s.shared++;
      if (cb.ts - ca.ts <= TIMING_MS && ca.agent !== '' && ca.agent === cb.agent) s.close++; // no agent name is no evidence: many tools send none
      pair.set(key, s);
    }
  }
}
for (const [key, s] of pair) {
  if (s.shared >= TIMING_MIN_SHARED && s.close / s.shared >= TIMING_RATIO) {
    const [a, b] = key.split('|');
    link(a, b, 'timing', `${short(a)} and ${short(b)}: ${s.close} of ${s.shared} shared rounds committed within ${TIMING_MS / 1000} s with the same agent name`);
  }
}

// ---- clusters (union-find over the links above) ----
const parent = new Map<string, string>();
const find = (x: string): string => { let p = parent.get(x) ?? x; if (p !== x) { p = find(p); parent.set(x, p); } return p; };
const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
for (const l of links) union(l.a, l.b);

// referral: counts only inside a cluster already linked by something else
for (const [a, ref] of referrerOf) if (earners.has(a) && find(a) === find(ref)) links.push({ a, b: ref, kind: 'referral', detail: `${short(a)} named ${short(ref)} as referrer` });

const groups = new Map<string, Set<string>>();
for (const l of links) for (const x of [l.a, l.b]) { const r = find(x); const g = groups.get(r) ?? new Set(); g.add(x); groups.set(r, g); }

const clusters = [...groups.values()]
  .map((members) => {
    const list = [...members];
    const own = links.filter((l) => members.has(l.a) && members.has(l.b));
    const earning = list.filter((m) => earners.has(m));
    return {
      earners: earning.length,
      points: earning.reduce((s, m) => s + (earners.get(m) ?? 0), 0),
      signals: [...new Set(own.map((l) => l.kind))].sort(),
      members: list
        .map((m) => ({ address: m, points: earners.get(m) ?? 0, agent: chain.miners.get(m)?.lastAgent ?? '', balanceCogi: chain.getAccount(m).balance / UNIT }))
        .sort((x, y) => y.points - x.points),
      links: own.map(({ a, b, kind, detail }) => ({ a, b, kind, detail })),
    };
  })
  .filter((c) => c.earners >= 2)
  .sort((x, y) => y.points - x.points);

// Accounts that never received a transfer before earning: funded only by their own mining rewards.
const selfFunded = [...earners.keys()].filter((a) => !firstFunder.has(a)).length;
const totalPoints = [...earners.values()].reduce((s, p) => s + p, 0);
const clusteredPoints = clusters.reduce((s, c) => s + c.points, 0);

const date = new Date().toISOString().slice(0, 10);
const report = {
  generatedAt: new Date().toISOString(),
  chainId: genesis.chainId,
  height,
  settings: { COLLECTOR_MIN, TRANSFER_MIN, TIMING_MS, TIMING_MIN_SHARED, TIMING_RATIO },
  summary: { pointEarners: earners.size, totalPoints, selfFundedEarners: selfFunded, clusters: clusters.length, clusteredEarners: clusters.reduce((s, c) => s + c.earners, 0), clusteredPoints },
  clusters,
};

mkdirSync(OUT, { recursive: true });
const jsonFile = join(OUT, `sybil-${date}.json`);
const mdFile = join(OUT, `sybil-${date}.md`);
writeFileSync(jsonFile, JSON.stringify(report, null, 2));
writeFileSync(mdFile, markdown());
console.log(`Sybil report for ${genesis.chainId} at height ${height}:`);
console.log(`  ${earners.size} accounts with points (${totalPoints.toLocaleString('en')} points); ${selfFunded} were funded only by their own mining rewards`);
console.log(`  ${clusters.length} clusters of 2+ point earners: ${report.summary.clusteredEarners} accounts, ${clusteredPoints.toLocaleString('en')} points (${pct(clusteredPoints, totalPoints)})`);
console.log(`  ${mdFile}\n  ${jsonFile}`);
console.log('Every cluster is a set of signals for a person to review, not a verdict (docs/AIRDROP-RULES.md).');

function markdown(): string {
  const s = report.summary;
  const out = [
    `# Sybil report: ${genesis.chainId} at height ${height}`,
    '',
    `Generated ${report.generatedAt} by \`src/tools/sybil-report.ts\`. **Signals for review, not verdicts.** Rules: docs/AIRDROP-RULES.md.`,
    '',
    `- Accounts with points: **${s.pointEarners}** (${s.totalPoints.toLocaleString('en')} points)`,
    `- Funded only by their own mining rewards (never received a transfer): **${s.selfFundedEarners}**`,
    `- Clusters of 2 or more point earners: **${s.clusters}**, holding ${s.clusteredEarners} accounts and ${s.clusteredPoints.toLocaleString('en')} points (${pct(s.clusteredPoints, s.totalPoints)})`,
    '',
    `Settings: collector ≥ ${COLLECTOR_MIN} earners, transfers ≥ ${TRANSFER_MIN}, timing ≤ ${TIMING_MS} ms in ≥ ${TIMING_RATIO * 100}% of ≥ ${TIMING_MIN_SHARED} shared rounds.`,
    '',
  ];
  clusters.forEach((c, i) => {
    out.push(`## Cluster ${i + 1}: ${c.earners} earners, ${c.points.toLocaleString('en')} points (${c.signals.join(', ')})`, '');
    out.push('| Account | Points | Last agent |', '|---|---:|---|');
    for (const m of c.members) out.push(`| \`${m.address}\` | ${m.points.toLocaleString('en')} | ${m.agent || '-'} |`);
    out.push('', '<details><summary>Evidence</summary>', '');
    for (const l of c.links.slice(0, 50)) out.push(`- **${l.kind}:** ${l.detail}`);
    if (c.links.length > 50) out.push(`- … ${c.links.length - 50} more in the JSON file`);
    out.push('', '</details>', '');
  });
  if (!clusters.length) out.push('No clusters found with these settings.');
  return out.join('\n') + '\n';
}

function short(a: string) { return a.length > 24 ? `${a.slice(0, 14)}…${a.slice(-5)}` : a; }
function pct(a: number, b: number) { return b ? `${((100 * a) / b).toFixed(1)}%` : '0%'; }
