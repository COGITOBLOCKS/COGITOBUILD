import { ArrowUpRight, BadgeCheck, FileCode2, KeyRound, ShieldCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { COGITA_DOCS } from '../data/cogitaData';

interface Pillar {
  icon: LucideIcon;
  tone: string;
  glow: string;
  kicker: string;
  title: string;
  body: string;
  link: { label: string; href: string };
}

const PILLARS: Pillar[] = [
  {
    icon: ShieldCheck,
    tone: 'text-[#ff5c94]',
    glow: 'rgba(232,23,93,0.28)',
    kicker: 'Standard',
    title: 'NIST-standard signatures',
    body: 'Every key, transaction and block is signed with ML-DSA-87, the strongest parameter set of NIST FIPS 204. No elliptic curves anywhere in the chain.',
    link: { label: 'Read FIPS 204', href: 'https://csrc.nist.gov/pubs/fips/204/final' },
  },
  {
    icon: FileCode2,
    tone: 'text-[var(--cg-violet)]',
    glow: 'rgba(139,92,246,0.26)',
    kicker: 'Open source',
    title: 'Every line is public',
    body: 'The node, wallet, puzzle generator and this website are MIT licensed. Run a follower node and it re-verifies every block, signature and balance itself.',
    link: { label: 'View the code', href: COGITA_DOCS.github },
  },
  {
    icon: BadgeCheck,
    tone: 'text-[var(--cg-cyan)]',
    glow: 'rgba(124,199,255,0.22)',
    kicker: 'Reviewed',
    title: 'Attacked on purpose',
    body: 'In December 2026 an external code audit and two independent red teams tried to break the chain. No one could mint coins, double-spend, replay or forge a transaction, and every finding was fixed.',
    link: { label: 'Read the review', href: COGITA_DOCS.securityReview },
  },
  {
    icon: KeyRound,
    tone: 'text-[var(--cg-good)]',
    glow: 'rgba(110,231,160,0.2)',
    kicker: 'Non-custodial',
    title: 'Your keys, your approval',
    body: 'Your 24 recovery words never leave your device. AI connectors get a mining-only key that can answer puzzles but can never move coins.',
    link: { label: 'How keys work', href: COGITA_DOCS.howToWallet },
  },
];

export function TrustSection() {
  return (
    <section id="trust" aria-labelledby="trust-heading" className="relative mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-24">
      <div className="grid gap-10 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">
          <p className="cg-eyebrow">Verify, don&rsquo;t trust</p>
          <h2
            id="trust-heading"
            className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl"
          >
            Built to be checked, <span className="cg-gradient-text">not believed.</span>
          </h2>
        </div>
        <p className="max-w-xl text-base leading-relaxed text-[var(--cg-text-soft)] lg:col-span-5 sm:text-lg">
          Every claim on this page points to something you can inspect yourself: the standard,
          the source code, the security review and the live chain.
        </p>
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PILLARS.map((p) => {
          const Icon = p.icon;
          return (
            <article key={p.title} className="cg-surface group flex flex-col overflow-hidden rounded-3xl p-6 sm:p-7">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full blur-2xl transition-opacity duration-500 group-hover:opacity-100"
                style={{ background: `radial-gradient(circle, ${p.glow}, transparent 70%)`, opacity: 0.7 }}
              />
              <span className="relative inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--cg-glass-edge)] bg-[var(--cg-bg)]/60">
                <Icon className={`h-5 w-5 ${p.tone}`} aria-hidden="true" />
              </span>
              <p className="relative mt-6 font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--cg-muted)]">
                {p.kicker}
              </p>
              <h3 className="relative mt-2 text-xl font-bold text-[var(--cg-text)]">{p.title}</h3>
              <p className="relative mt-3 flex-1 text-[15px] leading-relaxed text-[var(--cg-text-soft)]">{p.body}</p>
              <a
                href={p.link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="relative mt-6 inline-flex min-h-[44px] items-center gap-1.5 self-start text-sm font-semibold text-[var(--cg-text)] transition-colors hover:text-[#ff5c94]"
              >
                {p.link.label}
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
              </a>
            </article>
          );
        })}
      </div>

      <p className="mt-8 text-center text-[13px] text-[var(--cg-muted)]">
        This is a public testnet. Testnet COGITA has no monetary value, and full external audits of
        cryptography, consensus and economics come before any mainnet.
      </p>
    </section>
  );
}
