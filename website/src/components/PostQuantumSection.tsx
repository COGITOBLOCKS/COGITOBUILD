import { onTabListKey } from '../lib/tabs';
import { useState } from 'react';
import { COGITA_DOCS } from '../data/cogitaData';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';

type Scheme = 'mldsa87' | 'mldsa65' | 'ecdsa';

/** Sizes in bytes. ML-DSA from NIST FIPS 204 (Table 2); ECDSA secp256k1 as a 64-byte compact signature and 33-byte compressed key. */
const SCHEMES: Record<Scheme, { label: string; standard: string; role: string; sig: number; pk: number; quantum: string }> = {
  mldsa87: {
    label: 'ML-DSA-87',
    standard: 'NIST FIPS 204 · security category 5',
    role: 'The default on Cogita Chain: every cog87_ address, transaction and block header.',
    sig: 4627,
    pk: 2592,
    quantum: 'Lattice-based; no known quantum attack',
  },
  mldsa65: {
    label: 'ML-DSA-65',
    standard: 'NIST FIPS 204 · security category 3',
    role: 'Accepted through the address algorithm tag, which is how the chain can change schemes without breaking its history.',
    sig: 3309,
    pk: 1952,
    quantum: 'Lattice-based; no known quantum attack',
  },
  ecdsa: {
    label: 'ECDSA secp256k1',
    standard: 'Elliptic curve · used by most older chains',
    role: 'Never used on Cogita Chain. Shown only for scale.',
    sig: 64,
    pk: 33,
    quantum: 'Broken by Shor’s algorithm on a large quantum computer',
  },
};

const CELL = 32; // bytes per square

function Bytes({ n, label }: { n: number; label: string }) {
  const cells = Math.ceil(n / CELL);
  return (
    <figure className="m-0">
      <figcaption className="flex items-baseline justify-between gap-4 border-b border-[var(--line-2)] pb-2">
        <span className="t-label">{label}</span>
        <span className="t-data text-[var(--step-small)]">{n.toLocaleString('en-US')} bytes</span>
      </figcaption>
      <div className="bytes-grid mt-3" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }} role="img" aria-label={`${label}: ${n.toLocaleString('en-US')} bytes, ${cells} squares of ${CELL} bytes`}>
        {Array.from({ length: cells }, (_, i) => (
          <i key={i} style={i === cells - 1 && n % CELL ? { opacity: 0.35 + (0.65 * (n % CELL)) / CELL } : undefined} />
        ))}
      </div>
    </figure>
  );
}

const EVIDENCE: Array<{ k: string; title: string; body: string; href: string; link: string }> = [
  {
    k: 'Standard',
    title: 'NIST-standard signatures',
    body: 'Every key, transaction and block is signed with ML-DSA-87, the strongest parameter set of NIST FIPS 204. No elliptic curves anywhere in the chain.',
    href: 'https://csrc.nist.gov/pubs/fips/204/final',
    link: 'Read FIPS 204',
  },
  {
    k: 'Open source',
    title: 'Every line is public',
    body: 'The node, wallet, puzzle generator and this website are MIT licensed. Run a follower node and it re-verifies every block, signature and balance itself, from block 1.',
    href: COGITA_DOCS.github,
    link: 'View the code',
  },
  {
    k: 'Reviewed',
    title: 'Attacked on purpose',
    body: 'In December 2026 an external code audit and two independent red teams tried to break the chain. No one could mint coins, double-spend, replay or forge a transaction, and every finding was fixed.',
    href: COGITA_DOCS.securityReview,
    link: 'Read the review',
  },
  {
    k: 'Non-custodial',
    title: 'Your keys, your approval',
    body: 'Your 24 recovery words never leave your device. AI connectors get a mining-only key that can answer puzzles but can never move coins, set referrers or claim names.',
    href: COGITA_DOCS.howToWallet,
    link: 'How keys work',
  },
];

export function PostQuantumSection() {
  const [scheme, setScheme] = useState<Scheme>('mldsa87');
  const s = SCHEMES[scheme];
  return (
    <section id="post-quantum" data-scene="quantum" data-lattice className="chapter" aria-labelledby="pq-title">
      <div className="wrap relative z-[1]">
        <ChapterHead n="06" name="Post-quantum" aside="From block zero" />

        <div className="grid12 gap-y-8">
          <div className="col-span-4 lg:col-span-9">
            <Kinetic as="h2" id="pq-title" className="t-chapter" text="Signed for the *next* computer." />
          </div>
          <p className="t-lead col-span-4 max-w-[52ch] lg:col-span-6 lg:col-start-7">
            Most blockchains sign with elliptic curves, which a large enough quantum computer could forge. Cogita Chain signs
            everything with lattices instead. The cost is size, and it is shown here honestly. Nodes check every signature, then
            store them apart from the chain, so the chain itself stays small.
          </p>
        </div>

        <div className="mt-[var(--space-l)] grid12 gap-y-10">
          <div className="col-span-4 lg:col-span-4">
            <div className="tabs" role="tablist" aria-label="Compare signature schemes" onKeyDown={onTabListKey}>
              {(Object.keys(SCHEMES) as Scheme[]).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={scheme === k} tabIndex={scheme === k ? 0 : -1} aria-controls="pq-panel" onClick={() => setScheme(k)}>
                  {SCHEMES[k].label}
                </button>
              ))}
            </div>
            <div id="pq-panel" role="tabpanel" aria-live="polite" className="mt-8">
              <h3 className="t-h3">{s.label}</h3>
              <p className="t-data mt-2 text-[var(--step-meta)] text-[var(--fg-3)]">{s.standard}</p>
              <p className="t-small mt-5 max-w-[40ch] text-[var(--fg-2)]">{s.role}</p>
              <p className="mt-5 flex items-start gap-3 text-[var(--step-small)]">
                <span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 ${scheme === 'ecdsa' ? 'bg-[var(--bad)]' : 'bg-[var(--good)]'}`} />
                {s.quantum}
              </p>
            </div>
          </div>
          <div className="col-span-4 grid content-start gap-10 lg:col-span-7 lg:col-start-6">
            <Bytes n={s.sig} label="Signature" />
            <Bytes n={s.pk} label="Public key" />
            <p className="t-small text-[var(--fg-4)]">
              One square is {CELL} bytes. ML-DSA sizes from FIPS 204; ECDSA shown as a 64-byte compact signature and a 33-byte
              compressed key.
            </p>
          </div>
        </div>

        <h3 className="t-label mt-[var(--space-xl)]">Don’t take our word for it</h3>
        {/* Read like a receipt: the claim, the evidence, and where to check it yourself. */}
        <ol className="receipt mt-4">
          {EVIDENCE.map((e, i) => (
            <li key={e.k}>
              <span className="k t-data">6.{i + 1} · {e.k}</span>
              <div className="c">
                <h4 className="t-h3">{e.title}</h4>
                <p className="t-small mt-2 text-[var(--fg-2)]">{e.body}</p>
              </div>
              <a className="link" href={e.href} {...(e.href.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
                <span className="rule">{e.link}</span>
                <Icon name="arrow-ur" className="ico" />
              </a>
            </li>
          ))}
        </ol>
        <p className="t-small mt-6 text-[var(--fg-4)]">
          This is a public testnet. Testnet COGITA has no monetary value, and full external audits of cryptography, consensus
          and economics come before any mainnet. Addresses and signatures carry an explicit algorithm tag; any node replays
          blocks to recompute every balance, Season 1 point and referral credit.
        </p>
      </div>
    </section>
  );
}
