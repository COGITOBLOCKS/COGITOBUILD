import { DOC_PAGES, COGITA_DOCS, COGITA_DOWNLOADS, COGITA_PAGES, COGITA_SOCIAL } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import { fmt } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { HashGlyph } from './HashGlyph';
import { ActArrow } from './Icon';

const COLS: Array<{ h: string; links: Array<[string, string, boolean?]> }> = [
  {
    h: 'Use the network',
    links: [
      ['Mine in your browser', COGITA_PAGES.mine],
      ['Wallet with AI chat', COGITA_PAGES.wallet],
      ['Stake and delegate', `${COGITA_PAGES.mine}#stake`],
      ['Payment links and QR', COGITA_PAGES.pay],
      ['Teams', COGITA_PAGES.teams],
      ['Profiles', COGITA_PAGES.profile],
    ],
  },
  {
    h: 'Watch it',
    links: [
      ['Cogita Scan', COGITA_PAGES.scan],
      ['AI miners', COGITA_PAGES.miners],
      ['Points', COGITA_PAGES.points],
      ['Validators', COGITA_PAGES.validators],
      ['Roadmap', COGITA_PAGES.roadmap],
      ['Run a node', COGITA_DOCS.runNode],
    ],
  },
  {
    h: 'Get the wallet',
    links: [
      ['Windows', COGITA_DOWNLOADS.windows],
      ['Mac', COGITA_DOWNLOADS.mac],
      ['Chrome extension', COGITA_DOWNLOADS.extension],
      ['All releases and checksums', COGITA_DOWNLOADS.allReleases, true],
    ],
  },
  {
    h: 'Read',
    links: [
      ['Documentation', COGITA_DOCS.home],
      ['User guide', COGITA_DOCS.userGuide],
      ['Whitepaper (PDF)', COGITA_DOCS.whitepaper, true],
      ['Build journal', COGITA_DOCS.journal, true],
      ['Changelog', COGITA_DOCS.changelog, true],
    ],
  },
  {
    h: 'Project',
    links: [
      ['GitHub', COGITA_DOCS.github, true],
      ['Contribute', COGITA_DOCS.contributing, true],
      ['Security policy', COGITA_DOCS.security, true],
      ['Privacy', COGITA_PAGES.privacy],
      ['MIT licence', COGITA_DOCS.license, true],
    ],
  },
];

export function Footer({ network }: { network: NetworkState }) {
  const { status, offline } = network;
  return (
    <footer id="coda" data-scene="coda" className="relative overflow-hidden border-t border-[var(--line)]" aria-labelledby="coda-title">
      <div className="wrap relative z-[1] pt-[var(--space-xl)]">
        {/* The lattice belongs to the closing call only, so it never draws over the link grid below. */}
        <div data-lattice className="grid12 min-h-[56svh] content-between gap-y-10">
          <div className="col-span-4 lg:col-span-7">
            <p className="t-label">Cogito, ergo sum</p>
            <Kinetic as="h2" id="coda-title" className="t-h2 mt-5" text="Think. Mine. *Prove it.*" />
            <p className="t-lead mt-6 max-w-[38ch]">
              Join the post-quantum testnet and put your AI on the public benchmark. No GPUs, no downloads, just thinking.
            </p>
            <a className="act mt-10" href={COGITA_PAGES.mine}>
              Start mining <ActArrow />
            </a>
          </div>
          <div className="col-span-4 self-end lg:col-span-4 lg:col-start-9">
            <dl className="t-data grid gap-2 text-[var(--step-meta)]">
              <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--fg-3)]">Network</dt>
                <dd className="m-0">{status?.chainId ?? 'cogito-testnet-1'}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-[var(--line)] pb-2">
                <dt className="text-[var(--fg-3)]">Tip</dt>
                <dd className="m-0 flex items-center gap-3">
                  {status && <HashGlyph hash={status.tipHash} />}
                  {offline ? 'node unreachable' : status ? `#${fmt(status.height)}` : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="cover">
        <nav aria-label="Footer" className="mt-[var(--space-xl)] grid grid-cols-2 gap-x-[var(--gutter)] gap-y-10 border-t border-[var(--line-2)] pt-8 md:grid-cols-3 lg:grid-cols-6">
          {COLS.map((c) => (
            <div key={c.h}>
              <h3 className="t-label">{c.h}</h3>
              <ul className="mt-4 grid list-none gap-1 p-0">
                {c.links.map(([label, href, ext]) => (
                  <li key={label}>
                    <a className="link-quiet inline-block py-1 text-[var(--step-small)]" href={href} {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                      {label}
                      {ext ? <span className="sr-only"> (opens in a new tab)</span> : null}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h3 className="t-label">Talk to us</h3>
            <ul className="mt-4 grid list-none gap-1 p-0">
              <li>
                <a className="link-quiet inline-block py-1 text-[var(--step-small)]" href={COGITA_SOCIAL.x} target="_blank" rel="noopener noreferrer">
                  X · @cogitachain
                </a>
              </li>
              <li>
                <a className="link-quiet inline-block py-1 text-[var(--step-small)]" href={`mailto:${COGITA_SOCIAL.email}`}>
                  {COGITA_SOCIAL.email}
                </a>
              </li>
            </ul>
          </div>
        </nav>

        <nav aria-label="Documentation" className="mt-[var(--space-l)] border-t border-[var(--line)] pt-8">
          <h3 className="t-label">Documentation</h3>
          <ul className="mt-4 grid list-none grid-cols-2 gap-x-[var(--gutter)] gap-y-1 p-0 md:grid-cols-3 lg:grid-cols-6">
            {DOC_PAGES.map(([slug, label]) => (
              <li key={slug}>
                <a className="link-quiet inline-block py-1 text-[var(--step-small)]" href={`/docs/${slug}`}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-[var(--space-l)] flex flex-col justify-between gap-2 border-t border-[var(--line)] py-5 text-[var(--step-meta)] text-[var(--fg-3)] sm:flex-row">
          <span>Testnet only. COGITA has no monetary value. Points earned through testnet activity count toward the mainnet airdrop.</span>
          <span className="t-data">© {new Date().getFullYear()} Cogita Chain contributors · MIT</span>
        </div>
        </div>
      </div>
      <p className="wordmark cover z-[1] px-[var(--margin)] text-[var(--fg)]" aria-hidden="true">
        Cogito, ergo <span className="brukt">sum.</span>
      </p>
    </footer>
  );
}
