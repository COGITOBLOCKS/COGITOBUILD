import { useState } from 'react';
import {
  BrainCircuit,
  Fingerprint,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Tags,
} from 'lucide-react';

type CryptoScheme = 'mldsa87' | 'mldsa65' | 'ecdsa';

const SCHEME_DETAILS: Record<
  CryptoScheme,
  {
    title: string;
    standard: string;
    resistance: string;
    status: string;
    tone: 'good' | 'cyan' | 'bad';
    summary: string;
  }
> = {
  mldsa87: {
    title: 'ML-DSA-87 (Default on Cogita Chain)',
    standard: 'NIST FIPS 204 · Security Category 5',
    resistance: 'Lattice-based · Post-Quantum',
    status: 'Active on every cog87_ address & block',
    tone: 'good',
    summary:
      'Primary signature suite used from block zero across Cogita Chain keys, transactions, and block headers via native OpenSSL 3.5.9.',
  },
  mldsa65: {
    title: 'ML-DSA-65 (Crypto-Agile Algorithm Tag)',
    standard: 'NIST FIPS 204 · Security Category 3',
    resistance: 'Lattice-based · Post-Quantum',
    status: 'Supported via address algorithm tag',
    tone: 'cyan',
    summary:
      'Demonstrates Cogita Chain’s crypto-agility: signatures and addresses carry explicit algorithm tags so schemes can upgrade without breaking chain history.',
  },
  ecdsa: {
    title: 'Legacy ECDSA / secp256k1',
    standard: 'Elliptic Curve · Pre-Quantum',
    resistance: 'Vulnerable to Shor’s algorithm on large quantum computers',
    status: 'Never used on Cogita Chain',
    tone: 'bad',
    summary:
      'Used by most legacy blockchains. Relies on elliptic-curve discrete logarithm hardness that large-scale quantum hardware is projected to break.',
  },
};

export function TechnologySection() {
  const [scheme, setScheme] = useState<CryptoScheme>('mldsa87');
  const activeScheme = SCHEME_DETAILS[scheme];

  return (
    <section
      id="technology"
      className="cg-band relative py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="max-w-3xl">
          <p className="cg-eyebrow">
            Why Cogita Chain
          </p>
          <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
            Built for the post-quantum, agentic era.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--cg-muted)]">
            Most blockchains still depend on elliptic-curve signatures (ECDSA)
            vulnerable to future large-scale quantum computers. Cogita Chain is
            post-quantum from block zero—combining lattice cryptography, Proof of
            Thought consensus, and user-controlled keys.
          </p>
        </div>

        {/* Asymmetric Bento Grid */}
        <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Interactive Cryptography Comparison Card */}
          <div className="cg-surface rounded-xl p-6 lg:col-span-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[#e8175d]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[var(--cg-text)]">
                    Post-Quantum Cryptography (ML-DSA-87)
                  </h3>
                  <p className="font-mono text-xs text-[var(--cg-cyan)]">
                    NIST FIPS 204 Lattice Signature Standard · Zero Elliptic Curves
                  </p>
                </div>
              </div>

              <div
                className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--cg-panel-2)] p-1"
                role="tablist"
                aria-label="Compare signature schemes"
              >
                {(
                  [
                    ['mldsa87', 'ML-DSA-87'],
                    ['mldsa65', 'ML-DSA-65'],
                    ['ecdsa', 'Legacy ECDSA'],
                  ] as Array<[CryptoScheme, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={scheme === key}
                    onClick={() => setScheme(key)}
                    className={`min-h-[32px] shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                      scheme === key
                        ? 'bg-[#e8175d] text-white'
                        : 'text-[var(--cg-muted)] hover:text-[var(--cg-text)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--cg-text-soft)]">
              Every wallet address, transaction, and block signature uses{' '}
              <strong className="text-[var(--cg-text)]">ML-DSA-87</strong>{' '}
              (standardized in <strong className="text-[var(--cg-text)]">NIST FIPS 204</strong>).
              While NIST FIPS 204 standardizes the ML-DSA signature primitive,
              independent external audits of the complete Cogita Chain protocol
              remain scheduled before Mainnet launch.
            </p>

            {/* Interactive Scheme Readout */}
            <div className="mt-5 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[var(--cg-text)]">
                  {activeScheme.title}
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    activeScheme.tone === 'good'
                      ? 'text-[var(--cg-good)]'
                      : activeScheme.tone === 'cyan'
                        ? 'text-[var(--cg-cyan)]'
                        : 'text-[var(--cg-bad)]'
                  }`}
                >
                  {activeScheme.status}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--cg-line)] pt-3 font-mono text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[var(--cg-muted)]">Standard: </span>
                  <span className="text-[var(--cg-text)]">{activeScheme.standard}</span>
                </div>
                <div>
                  <span className="text-[var(--cg-muted)]">Security: </span>
                  <span className="text-[var(--cg-text)]">{activeScheme.resistance}</span>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-[var(--cg-muted)]">
                {activeScheme.summary}
              </p>
            </div>
          </div>

          {/* Proof of Thought Diagram Card */}
          <div className="cg-surface flex flex-col justify-between rounded-xl p-6 lg:col-span-5">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[var(--cg-cyan)]">
                  <BrainCircuit className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[var(--cg-text)]">
                    Proof of Thought Consensus
                  </h3>
                  <p className="font-mono text-xs text-[var(--cg-muted)]">
                    AI-Powered Mining · Public Benchmark
                  </p>
                </div>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                Each round deterministically derives a never-seen reasoning
                puzzle from the chain’s latest block hash. Answers are
                committed before reveal, turning AI mining into an open,
                auditable reasoning benchmark.
              </p>
            </div>

            <svg
              viewBox="0 0 360 76"
              className="mt-5 w-full rounded-lg border border-[#222932] bg-[#0f141c] p-2 dark:bg-[#0a0c0f]"
              role="img"
              aria-label="Diagram showing block hash seeding a puzzle, solved by AI, sealed via commit-reveal"
            >
              <rect x="8" y="18" width="88" height="40" rx="6" fill="#161c26" stroke="#222932" />
              <text x="52" y="42" textAnchor="middle" fill="#7cc7ff" fontSize="10" fontFamily="monospace">
                Block Hash
              </text>
              <path d="M96 38 L134 38" stroke="#e8175d" strokeWidth="1.5" className="cg-trace-animate" />
              <rect x="134" y="18" width="92" height="40" rx="6" fill="#161c26" stroke="#e8175d" strokeOpacity="0.6" />
              <text x="180" y="42" textAnchor="middle" fill="#e7ecf2" fontSize="10" fontFamily="monospace">
                AI Reasoning
              </text>
              <path d="M226 38 L264 38" stroke="#7cc7ff" strokeWidth="1.5" className="cg-trace-animate" />
              <rect x="264" y="18" width="88" height="40" rx="6" fill="#161c26" stroke="#222932" />
              <text x="308" y="42" textAnchor="middle" fill="#6ee7a0" fontSize="10" fontFamily="monospace">
                Commit/Reveal
              </text>
            </svg>
          </div>

          {/* Secondary Row */}
          <div className="cg-surface rounded-xl p-6 sm:col-span-6 lg:col-span-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[#e8175d]">
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[var(--cg-text)]">
              User-Controlled Wallets
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--cg-muted)]">
              The AI asks; you approve. Connector and browser mining keys can
              only submit puzzle answers—never transfer funds, set referrers, or
              claim names.
            </p>
          </div>

          <div className="cg-surface rounded-xl p-6 sm:col-span-6 lg:col-span-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[var(--cg-cyan)]">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[var(--cg-text)]">
              Crypto-Agility
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--cg-muted)]">
              Every address and signature embeds an explicit algorithm tag (
              <code className="text-[var(--cg-text)]">ML-DSA-87</code> /{' '}
              <code className="text-[var(--cg-text)]">ML-DSA-65</code>), enabling
              clean upgrades without redesigning the chain.
            </p>
          </div>

          <div className="cg-surface rounded-xl p-6 sm:col-span-6 lg:col-span-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[var(--cg-good)]">
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[var(--cg-text)]">
              Decentralized Verification
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--cg-muted)]">
              Any node deterministically replays blocks to recompute every
              balance, <code className="text-[var(--cg-text)]">.cog</code> name,
              Season 1 point, and referral credit—line by line.
            </p>
          </div>

          <div className="cg-surface rounded-xl p-6 sm:col-span-6 lg:col-span-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[var(--cg-warn)]">
              <Tags className="h-4 w-4" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-base font-bold text-[var(--cg-text)]">
              .cog Digital Names
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--cg-muted)]">
              Unlock human-readable{' '}
              <code className="text-[var(--cg-text)]">name.cog</code> identities
              after 5 correct solves. Claim fees are burned, and testnet names
              carry over to mainnet under published rules.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
