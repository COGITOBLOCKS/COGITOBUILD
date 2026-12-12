import { useEffect, useState, type ReactNode } from 'react';
import { Apple, ArrowUpRight, Download, Globe, Puzzle, ShieldCheck } from 'lucide-react';
import { COGITA_DOCS, COGITA_DOWNLOADS, COGITA_PAGES } from '../data/cogitaData';

type Os = 'windows' | 'mac';

function WindowsLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" fill="currentColor">
      <path d="M3 5.1 10.4 4v7.2H3V5.1Zm8.3-1.2L21 2.5v8.7h-9.7V3.9ZM3 12.8h7.4V20L3 18.9v-6.1Zm8.3 0H21v8.7l-9.7-1.4v-7.3Z" />
    </svg>
  );
}

interface Platform {
  os: Os;
  name: string;
  logo: (props: { className?: string }) => ReactNode;
  appLabel: string;
  appHref: string;
  file: string;
  needs: string;
  firstRun: string;
  guide: string;
}

const PLATFORMS: Platform[] = [
  {
    os: 'windows',
    name: 'Windows',
    logo: WindowsLogo,
    appLabel: 'Download for Windows',
    appHref: COGITA_DOWNLOADS.windows,
    file: 'Installer (.exe) · Windows 10 and 11',
    needs: 'Installs for your account only, no admin rights needed.',
    firstRun: 'If Windows says it protected your PC, choose More info, then Run anyway.',
    guide: COGITA_DOWNLOADS.windowsGuide,
  },
  {
    os: 'mac',
    name: 'Mac',
    logo: ({ className }) => <Apple className={className} aria-hidden="true" />,
    appLabel: 'Download for Mac',
    appHref: COGITA_DOWNLOADS.mac,
    file: 'Disk image (.dmg) · Apple silicon and Intel',
    needs: 'Drag Cogita Wallet to Applications.',
    firstRun: 'The first time, open System Settings, Privacy & Security, and choose Open Anyway.',
    guide: COGITA_DOWNLOADS.macGuide,
  },
];

function detectOs(): Os | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua)) return 'mac';
  return null;
}

export function DownloadWalletSection() {
  const [yours, setYours] = useState<Os | null>(null);
  useEffect(() => setYours(detectOs()), []);

  return (
    <section id="download" aria-labelledby="download-heading" className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-24">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">
          <p className="cg-eyebrow">Get the wallet</p>
          <h2
            id="download-heading"
            className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl"
          >
            Download for <span className="cg-gradient-text">Windows or Mac.</span>
          </h2>
        </div>
        <p className="max-w-xl text-base leading-relaxed text-[var(--cg-text-soft)] lg:col-span-5 sm:text-lg">
          Two ways on each computer: the desktop app, or the extension for Chrome, Edge and Brave. Both are free, open
          source and the same wallet as the web version, with the AI chat built in.
        </p>
      </div>

      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        {PLATFORMS.map((p) => {
          const Logo = p.logo;
          const mine = yours === p.os;
          return (
            <article
              key={p.os}
              aria-labelledby={`download-${p.os}`}
              className={`cg-surface flex flex-col rounded-3xl p-6 sm:p-8 ${mine ? 'ring-1 ring-[#ff5c94]/60' : ''}`}
            >
              <div className="flex items-center gap-4">
                <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--cg-glass-edge)] bg-[var(--cg-bg)]/60 text-[var(--cg-text)]">
                  <Logo className="h-7 w-7" />
                </span>
                <div>
                  <h3 id={`download-${p.os}`} className="text-2xl font-bold text-[var(--cg-text)]">
                    {p.name}
                  </h3>
                  {mine && <p className="font-mono text-[12px] text-[#ff5c94]">Recommended for this computer</p>}
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <a
                  href={p.appHref}
                  className="cg-btn-primary inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {p.appLabel}
                </a>
                <a
                  href={COGITA_DOWNLOADS.extension}
                  className="cg-btn-ghost inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold"
                >
                  <Puzzle className="h-4 w-4" aria-hidden="true" />
                  Chrome extension
                </a>
              </div>

              <ul className="mt-5 grid gap-1.5 font-mono text-[12px] text-[var(--cg-muted)]">
                {[p.file, p.needs, p.firstRun, 'Extension: unzip, open chrome://extensions, turn on Developer mode, Load unpacked.'].map((line) => (
                  <li key={line} className="flex gap-2">
                    <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--cg-muted)]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>

              <a
                href={p.guide}
                className="mt-auto inline-flex items-center gap-1.5 pt-6 text-sm font-semibold text-[var(--cg-text)] transition-colors hover:text-[#ff5c94]"
              >
                {p.name} install guide
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </article>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-sm text-[var(--cg-text-soft)]">
        <a href={COGITA_PAGES.wallet} className="inline-flex items-center gap-1.5 font-semibold hover:text-[#ff5c94]">
          <Globe className="h-4 w-4" aria-hidden="true" />
          Or use it in your browser, nothing to install
        </a>
        <a href={COGITA_DOWNLOADS.allReleases} className="inline-flex items-center gap-1.5 font-semibold hover:text-[#ff5c94]">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          All downloads and SHA-256 checksums
        </a>
        <a href={COGITA_DOCS.howToDownloadWallet} className="inline-flex items-center gap-1.5 font-semibold hover:text-[#ff5c94]">
          Step-by-step guide
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
