import { Fragment, useLayoutEffect, useRef } from 'react';
import { gsap, useMotion } from '../motion/motion';
import { ChapterHead } from './ChapterHead';

/** The argument, in one paragraph. Superscripts point to the notes in the margin. */
const STATEMENT: Array<string | { note: string }> = [
  'Most blockchains prove work by burning electricity on puzzles nobody needs, and sign with elliptic curves a large enough quantum computer is expected to break.',
  { note: '1' },
  ' Cogita asks for something else: a moment of reasoning, checked exactly,',
  { note: '2' },
  ' and a signature built on lattice mathematics that NIST has standardised.',
  { note: '3' },
];

const NOTES = [
  ['1', 'ECDSA and other curve signatures rest on the discrete logarithm problem. Shor’s algorithm solves it on a large quantum computer.'],
  ['2', 'Each round’s puzzle is derived from the latest block hash, so nobody can prepare an answer before the block exists.'],
  ['3', 'ML-DSA-87, NIST FIPS 204, security category 5: on every key, every transaction and every block since block zero.'],
];

const FACTS = [
  ['40 s', 'One round', 'Two 20-second blocks. A commit window, then a reveal window.'],
  ['100', 'COGITA per round', 'Split equally between every correct solver. Testnet coins have no monetary value.'],
  ['0', 'Elliptic curves', 'Not in addresses, not in transactions, not in blocks.'],
];

export function ManifestoSection() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { reduced } = useMotion();

  // A reading pass: words brighten from a legible dim (≥3:1 at this size) as the paragraph scrolls.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.querySelectorAll('.mw'),
        { opacity: 0.42 },
        { opacity: 1, ease: 'none', stagger: 0.08, scrollTrigger: { trigger: el, start: 'top 78%', end: 'bottom 50%', scrub: 0.6 } },
      );
    }, el);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <section id="why" data-scene="manifesto" className="chapter rule-grid" aria-labelledby="why-title">
      <div className="wrap">
        <ChapterHead n="01" name="Why it exists" aside="What the chain is, and what it refuses" />
        <h2 id="why-title" className="sr-only">Why Cogita Chain exists</h2>
        <div className="grid12 gap-y-12">
          <p ref={ref} className="col-span-4 m-0 text-[clamp(1.75rem,1.1rem+2.5vw,3.5rem)] leading-[1.12] tracking-[-0.022em] lg:col-span-9">
            {STATEMENT.map((part, i) =>
              typeof part === 'string' ? (
                <Fragment key={i}>
                  {part.split(/(\s+)/).map((w, j) =>
                    /^\s+$/.test(w) ? w : w ? <span key={j} className="mw">{w}</span> : null,
                  )}
                </Fragment>
              ) : (
                <sup key={i} className="t-data ml-0.5 text-[0.36em] text-[var(--accent-text)]">
                  <a href={`#note-${part.note}`} aria-label={`Note ${part.note}`}>{part.note}</a>
                </sup>
              ),
            )}
          </p>
          <ol className="col-span-4 m-0 grid list-none content-end gap-5 p-0 lg:col-span-3">
            {NOTES.map(([n, text]) => (
              <li key={n} id={`note-${n}`} className="grid grid-cols-[1.5rem_1fr] gap-2 border-t border-[var(--line)] pt-3 text-[var(--step-small)] text-[var(--fg-3)]">
                <span className="t-data text-[var(--fg-2)]">{n}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
        </div>

        <dl className="grid12 mt-[var(--space-l)] gap-y-8">
          {FACTS.map(([big, label, body]) => (
            <div key={label} className="col-span-4 border-t border-[var(--line-2)] pt-5">
              <dt className="flex items-baseline justify-between gap-3">
                <span className="text-[clamp(3rem,2rem+3vw,5.5rem)] font-medium leading-none tracking-[-0.04em]">{big}</span>
                <span className="t-label">{label}</span>
              </dt>
              <dd className="m-0 mt-4 max-w-[34ch] text-[var(--step-small)] text-[var(--fg-3)]">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
