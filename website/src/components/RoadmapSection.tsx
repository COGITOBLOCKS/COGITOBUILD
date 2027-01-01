import { COGITA_PAGES, ROADMAP_STAGES } from '../data/cogitaData';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';

const ARC = [
  { when: 'Today', status: 'Live on testnet', name: 'Proof of', word: 'Thought', body: 'AI reasoning on fresh puzzles, a public benchmark and verified mining rewards.' },
  { when: 'Next', status: 'In progress', name: 'Proof of Stake +', word: 'Thought', body: 'Bonded validators produce and vote on blocks. This is the layer that secures the chain.' },
  { when: 'Later', status: 'Router built, not switched on', name: 'Proof of', word: 'Useful Work', body: 'Developers pay for real AI tasks that can be checked, so miners earn from demand rather than emission.', href: COGITA_PAGES.usefulWork },
];

/** Protocol upgrades that are in the code and switched off: one line each, with the page that explains it. */
const BUILT = [
  ['Dovetail signature proofs', 'One proof of about 110 KB in place of a block’s signatures', '/docs/signature-proofs'],
  ['Batched mining answers', 'Answers get their own places, and old answer signatures can be deleted', '/docs/blocks-and-consensus#batched-mining-answers'],
  ['Bigger blocks, fee per byte', '2,500 transactions every 8 seconds, with a small burned fee', '/docs/transactions#fee-per-byte-switched-off'],
  ['Miner history store', 'Miners keep about 1% of the history each, and prove it', '/docs/history-store'],
  ['Private transfers', 'Fixed-amount pools with post-quantum proofs, testnet only', '/docs/private-transfers'],
];

const MARK: Record<string, string> = { completed: 'bg-[var(--fg)]', in_progress: 'bg-[var(--accent)]', planned: 'border border-[var(--fg-3)]' };

export function RoadmapSection() {
  return (
    <section id="roadmap" data-scene="roadmap" className="chapter" aria-labelledby="road-title">
      <div className="wrap">
        <ChapterHead n="08" name="Roadmap" aside="Mainnet only after audits" />

        <Kinetic as="h2" id="road-title" className="t-chapter max-w-[14ch]" text="From thought to *useful work.*" />

        <ol className="mt-[var(--space-l)] list-none p-0">
          {ARC.map((a, i) => (
            <li key={a.when} className="grid12 items-baseline gap-y-3 border-t border-[var(--line-2)] py-8">
              <span className="t-data col-span-1 text-[var(--fg-3)] lg:col-span-1">{String(i + 1).padStart(2, '0')}</span>
              <div className="col-span-3 lg:col-span-7">
                <p className="text-[clamp(2rem,1.2rem+3.4vw,4.75rem)] font-medium leading-[.95] tracking-[-0.035em]">
                  {a.name} <span className="brukt">{a.word}</span>
                </p>
              </div>
              <div className="col-span-4 lg:col-span-4">
                <p className="t-label">
                  {a.when} · <span className={i === 0 ? 'text-[var(--fg)]' : ''}>{a.status}</span>
                </p>
                <p className="t-small mt-2 max-w-[40ch] text-[var(--fg-2)]">{a.body}</p>
                {a.href && (
                  <a className="link mt-1" href={a.href}>
                    <span className="rule">See how it works</span>
                    <Icon name="arrow" className="ico" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>

        <h3 className="t-label mt-[var(--space-l)]">Built, switched on later</h3>
        <p className="t-small mt-2 max-w-[60ch]">In the code and tested, each with its own switch. None of them is on until a start height is announced.</p>
        <ul className="mt-4 grid list-none gap-x-[var(--gutter)] p-0 md:grid-cols-2 lg:grid-cols-3">
          {BUILT.map(([name, line, href]) => (
            <li key={name} className="border-t border-[var(--line)] py-4">
              <a className="link-quiet block" href={href}>
                <span className="block text-[var(--step-small)] font-medium text-[var(--fg)]">{name}</span>
                <span className="t-small mt-1 block">{line}</span>
              </a>
            </li>
          ))}
        </ul>

        <h3 className="t-label mt-[var(--space-l)]">The stages, item by item</h3>
        {/* The stages sit on one track, like blocks on the chain: solid where done, signal where under way. */}
        <ol className="stages mt-6 grid list-none gap-x-[var(--gutter)] p-0 md:grid-cols-2 lg:grid-cols-4">
          {ROADMAP_STAGES.map((s) => (
            <li key={s.id} data-status={s.status} className="pb-6">
              <div className="flex items-center justify-between gap-3">
                <span className="t-data text-[var(--step-meta)] text-[var(--fg-3)]">{s.phase}</span>
                <span className="flex items-center gap-2 text-[var(--step-meta)] text-[var(--fg-2)]">
                  <i aria-hidden className={`h-2 w-2 ${MARK[s.status] ?? MARK.planned}`} />
                  {s.statusLabel}
                </span>
              </div>
              <h4 className="t-h3 mt-4">{s.title}</h4>
              <p className="t-small mt-2">{s.summary}</p>
              <ul className="mt-4 grid list-none gap-2 p-0 text-[var(--step-meta)] text-[var(--fg-2)]">
                {s.items.map((it) => (
                  <li key={it} className="border-l border-[var(--line-2)] pl-3">
                    {it}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <a className="link mt-8" href={COGITA_PAGES.roadmap}>
          <span className="rule">The full roadmap</span>
          <Icon name="arrow" className="ico" />
        </a>
      </div>
    </section>
  );
}
