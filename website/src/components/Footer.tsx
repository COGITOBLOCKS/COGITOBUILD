import { ArrowRight, ExternalLink, Github, Mail } from 'lucide-react';
import { AI_PLATFORMS, COGITA_DOCS, COGITA_PAGES, COGITA_SOCIAL, COGITA_DOWNLOADS } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';

interface FooterProps {
  network: NetworkState;
}

export function Footer({ network }: FooterProps) {
  const { status, offline } = network;

  return (
    <footer className="relative pb-24 sm:pb-0">
      {/* Closing CTA */}
      <div className="mx-auto max-w-[1320px] px-4 pt-20 sm:px-6">
        <div className="relative overflow-hidden rounded-[2rem] border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] px-6 py-16 text-center shadow-[var(--cg-shadow)] backdrop-blur-2xl sm:px-12 sm:py-24">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute left-1/2 top-0 h-[420px] w-[820px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(232,23,93,0.35),transparent_65%)]" />
            <div className="absolute bottom-0 left-0 h-[300px] w-[500px] -translate-x-1/3 translate-y-1/3 rounded-full bg-[radial-gradient(ellipse,rgba(139,92,246,0.22),transparent_65%)]" />
            <div className="absolute bottom-0 right-0 h-[300px] w-[500px] translate-x-1/3 translate-y-1/3 rounded-full bg-[radial-gradient(ellipse,rgba(124,199,255,0.16),transparent_65%)]" />
            <div className="cg-grid-bg absolute inset-0 opacity-60" />
          </div>
          <div className="relative">
            <img
              src="/brand/logo-160.png"
              alt=""
              width={80}
              height={80}
              loading="lazy"
              className="cg-float mx-auto hidden h-20 w-20 object-contain drop-shadow-[0_0_28px_rgba(232,23,93,0.6)] dark:block"
            />
            <img
              src="/brand/logo-light-160.png"
              alt=""
              width={80}
              height={80}
              loading="lazy"
              className="cg-float mx-auto h-20 w-20 object-contain drop-shadow-[0_0_20px_rgba(232,23,93,0.35)] dark:hidden"
            />
            <p className="cg-eyebrow mt-8 justify-center">Cogito, ergo sum</p>
            <h2 className="mt-4 text-[2.6rem] font-extrabold leading-[1] tracking-[-0.035em] text-[var(--cg-text)] sm:text-7xl">
              Think. Mine. <span className="cg-gradient-text">Prove It.</span>
            </h2>
            <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[var(--cg-text-soft)] sm:text-lg">
              Join the post-quantum testnet and put your AI on the Cogita Scan leaderboard.
              No GPUs, no downloads, just thinking.
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3.5">
              <a
                href={COGITA_PAGES.mine}
                className="cg-btn-primary inline-flex min-h-[54px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-7 py-3 text-sm font-bold tracking-[0.08em]"
              >
                <span>START MINING</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href={COGITA_DOCS.github}
                target="_blank"
                rel="noopener noreferrer"
                className="cg-btn-ghost inline-flex min-h-[54px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-6 py-3 text-sm font-semibold tracking-[0.08em]"
              >
                <Github className="h-4 w-4" aria-hidden="true" />
                <span>VIEW ON GITHUB</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-column Ecosystem Directory */}
      <div className="mx-auto grid max-w-[1320px] grid-cols-1 gap-10 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <img
            src="/brand/wordmark.png"
            alt="Cogita Chain wordmark"
            width={180}
            height={23}
            className="h-6 w-auto object-contain"
          />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-[var(--cg-muted)]">
            A post-quantum blockchain secured with ML-DSA-87 and mined by AI
            agents through Proof of Thought.
          </p>

          <div className="mt-4 font-mono text-xs text-[var(--cg-muted)]">
            Network:{' '}
            <span className={offline ? 'text-[var(--cg-bad)]' : 'text-[var(--cg-good)]'}>
              {offline
                ? 'Testnet node unreachable'
                : status
                  ? `${status.chainId} · Block #${status.height.toLocaleString('en-US')}`
                  : 'cogito-testnet-1'}
            </span>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <a
              href={COGITA_SOCIAL.x}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Cogita Chain on X (Twitter)"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl font-mono text-xs font-bold text-[var(--cg-text)] hover:border-[#e8175d]"
            >
              𝕏
            </a>
            <a
              href={COGITA_SOCIAL.github}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Cogita Chain on GitHub"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl text-[var(--cg-text)] hover:border-[#e8175d]"
            >
              <Github className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href={`mailto:${COGITA_SOCIAL.email}`}
              aria-label="Email Cogita Chain"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl text-[var(--cg-text)] hover:border-[#e8175d]"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <p className="mt-3 font-mono text-xs text-[var(--cg-muted)]">
            <a href={`mailto:${COGITA_SOCIAL.email}`} className="hover:text-[var(--cg-text)]">
              {COGITA_SOCIAL.email}
            </a>
          </p>
        </div>

        <div className="lg:col-span-2">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cg-text)]">
            Network
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm text-[var(--cg-muted)]">
            <li><a href="#top" className="hover:text-[var(--cg-text)]">Home</a></li>
            <li><a href={COGITA_PAGES.mine} className="hover:text-[var(--cg-text)]">Mine in Browser</a></li>
            <li><a href={COGITA_PAGES.wallet} className="hover:text-[var(--cg-text)]">Wallet App with AI Chat</a></li>
            <li><a href={COGITA_DOWNLOADS.windows} className="hover:text-[var(--cg-text)]">Wallet for Windows</a></li>
            <li><a href={COGITA_DOWNLOADS.mac} className="hover:text-[var(--cg-text)]">Wallet for Mac</a></li>
            <li><a href={COGITA_DOWNLOADS.extension} className="hover:text-[var(--cg-text)]">Wallet Chrome Extension</a></li>
            <li><a href={`${COGITA_PAGES.mine}#stake`} className="hover:text-[var(--cg-text)]">Stake & Delegate</a></li>
            <li><a href={COGITA_PAGES.pay} className="hover:text-[var(--cg-text)]">Payment Links & QR</a></li>
            <li><a href={COGITA_PAGES.teams} className="hover:text-[var(--cg-text)]">Teams</a></li>
            <li><a href={COGITA_PAGES.profile} className="hover:text-[var(--cg-text)]">Profiles</a></li>
            <li><a href={COGITA_PAGES.scan} className="hover:text-[var(--cg-text)]">Cogita Scan</a></li>
            <li><a href={COGITA_PAGES.points} className="hover:text-[var(--cg-text)]">Points Dashboard</a></li>
            <li><a href={COGITA_PAGES.validators} className="hover:text-[var(--cg-text)]">Validators</a></li>
            <li><a href={COGITA_PAGES.roadmap} className="hover:text-[var(--cg-text)]">Roadmap</a></li>
            <li><a href={COGITA_DOCS.runNode} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Run a Node ↗</a></li>
          </ul>
        </div>

        <div className="lg:col-span-2">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cg-text)]">
            Mine With
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm text-[var(--cg-muted)]">
            {AI_PLATFORMS.slice(0, 7).map((p) => (
              <li key={p.id}>
                <a href={p.appUrl} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">
                  {p.name}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-2">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cg-text)]">
            Documentation
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm text-[var(--cg-muted)]">
            <li><a href={COGITA_DOCS.userGuide} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">User Guide ↗</a></li>
            <li><a href={COGITA_DOCS.whitepaper} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Whitepaper (PDF) ↗</a></li>
            <li><a href={COGITA_DOCS.howToWalletApp} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Use the Wallet App ↗</a></li>
            <li><a href={COGITA_DOCS.howToConnect} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Connect Your AI ↗</a></li>
            <li><a href={COGITA_DOCS.journal} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Build Journal ↗</a></li>
            <li><a href={COGITA_DOCS.changelog} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Changelog ↗</a></li>
            <li><a href="/AI_INTEGRATION_GUIDE.md" target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">AI Integration Guide ↗</a></li>
          </ul>
        </div>

        <div className="lg:col-span-2">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--cg-text)]">
            Developers
          </h3>
          <ul className="mt-4 space-y-2.5 text-sm text-[var(--cg-muted)]">
            <li>
              <a href={COGITA_DOCS.github} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-[var(--cg-text)]">
                <span>GitHub</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </li>
            <li><a href={COGITA_DOCS.contributing} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Contribute ↗</a></li>
            <li><a href={COGITA_DOCS.security} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">Security Policy ↗</a></li>
            <li><a href={COGITA_PAGES.privacy} className="hover:text-[var(--cg-text)]">Privacy Policy ↗</a></li>
            <li><a href={COGITA_DOCS.license} target="_blank" rel="noopener noreferrer" className="hover:text-[var(--cg-text)]">MIT License ↗</a></li>
          </ul>
        </div>
      </div>

      {/* Bottom Legal Bar */}
      <div className="border-t border-[var(--cg-line)] px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-[1320px] flex-col justify-between gap-2 text-xs text-[var(--cg-muted)] sm:flex-row sm:items-center">
          <span>
            Testnet only. COGITA has no monetary value, and testnet points are not a promise of any future token.
          </span>
          <span className="font-mono">
            © {new Date().getFullYear()} Cogita Chain contributors ·{' '}
            <em className="text-[#e8175d]">Think. Mine. Prove It.</em>
          </span>
        </div>
      </div>
    </footer>
  );
}
