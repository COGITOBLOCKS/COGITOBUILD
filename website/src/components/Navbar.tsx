import { useEffect, useRef, useState } from 'react';
import { COGITA_DOCS, COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import type { ThemeMode } from '../hooks/useTheme';
import { DUR, EASE, gsap, useMotion } from '../motion/motion';
import { HashGlyph } from './HashGlyph';
import { ActArrow, Icon } from './Icon';

/** Every route the network offers. The same set, in the same order, as the node pages' header. */
export const ROUTES: Array<{ id: string; label: string; href: string; note: string; external?: boolean }> = [
  { id: 'mine', label: 'Mine', href: COGITA_PAGES.mine, note: 'Solve the round in your browser' },
  { id: 'wallet', label: 'Wallet', href: COGITA_PAGES.wallet, note: 'The wallet app with AI chat' },
  { id: 'stake', label: 'Stake', href: `${COGITA_PAGES.mine}#stake`, note: 'Lock mined COGITA, earn points' },
  { id: 'pay', label: 'Pay', href: COGITA_PAGES.pay, note: 'Payment links and QR codes' },
  { id: 'teams', label: 'Teams', href: COGITA_PAGES.teams, note: 'Mine together' },
  { id: 'scan', label: 'Scan', href: COGITA_PAGES.scan, note: 'The block explorer' },
  { id: 'points', label: 'Points', href: COGITA_PAGES.points, note: 'Season 1, line by line' },
  { id: 'validators', label: 'Validators', href: COGITA_PAGES.validators, note: 'Run a node, bond 50,000' },
  { id: 'roadmap', label: 'Roadmap', href: COGITA_PAGES.roadmap, note: 'Toward Proof of Useful Work' },
  { id: 'howto', label: 'How-to', href: COGITA_DOCS.userGuide, note: 'The user guide', external: true },
  { id: 'github', label: 'GitHub', href: COGITA_DOCS.github, note: 'Every line, MIT licensed', external: true },
];

const INLINE = ['mine', 'wallet', 'scan', 'points', 'validators'];

interface NavbarProps {
  network: NetworkState;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Navbar({ network, theme, onToggleTheme }: NavbarProps) {
  const { status, offline, loading, secondsLeft } = network;
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { reduced, paused, setPaused, lenis } = useMotion();

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Menu: grows out of its trigger, locks scroll, traps focus, closes on Esc and returns focus.
  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    lenis?.stop();
    document.body.style.overflow = 'hidden';
    const focusables = () => Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'));
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      if (e.key === 'Tab') {
        const f = focusables();
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    let tl: gsap.core.Timeline | null = null;
    if (!reduced) {
      const r = triggerRef.current?.getBoundingClientRect();
      const ox = r ? r.left + r.width / 2 : window.innerWidth;
      const oy = r ? r.top + r.height / 2 : 0;
      tl = gsap.timeline();
      tl.fromTo(panel, { clipPath: `circle(0px at ${ox}px ${oy}px)` }, { clipPath: `circle(${Math.hypot(window.innerWidth, window.innerHeight)}px at ${ox}px ${oy}px)`, duration: DUR.ui * 1.4, ease: EASE.inOut });
      tl.from(panel.querySelectorAll('.idx-link'), { yPercent: 40, opacity: 0.3, duration: DUR.ui, ease: EASE.out, stagger: 0.035 }, 0.25);
    }
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      lenis?.start();
      tl?.kill();
      triggerRef.current?.focus();
    };
  }, [open, reduced, lenis]);

  const live = !loading && !offline && status;
  return (
    <>
      <header className={`nav ${solid ? 'is-solid' : ''}`}>
        <div className="wrap nav-in">
          <a href="#top" className="flex shrink-0 items-center gap-3" aria-label="Cogita Chain, back to top">
            <img src="/brand/logo-160.png" alt="" width={34} height={34} className="hidden h-[34px] w-[34px] dark:block" />
            <img src="/brand/logo-light-160.png" alt="" width={34} height={34} className="h-[34px] w-[34px] dark:hidden" />
            <img src="/brand/wordmark.png" alt="Cogita Chain" width={140} height={18} className="hidden h-[15px] w-auto sm:block" />
          </a>

          {/* Live instrument: block, the round clock and the tip hash in miniature. */}
          <a
            href="#network"
            className="ml-2 hidden items-center gap-3 border-l border-[var(--line)] pl-5 text-[13px] text-[var(--fg-3)] transition-colors hover:text-[var(--fg)] md:flex"
            aria-label={live ? `Testnet live, block ${status.height}, ${secondsLeft} seconds left in the commit window` : 'Testnet status'}
          >
            <span className={`status ${live ? 'live' : offline ? 'warn' : ''}`}>
              <i />
              {loading ? 'Connecting' : offline ? 'Reconnecting' : 'Testnet live'}
            </span>
            {live && (
              <>
                <span className="t-data text-[var(--fg-2)]">#{status.height.toLocaleString('en-US')}</span>
                <HashGlyph hash={status.tipHash} />
                <span className="t-data w-[3ch] text-right text-[var(--fg-2)]">{secondsLeft}s</span>
              </>
            )}
          </a>

          <nav className="nav-links ml-auto hidden items-center xl:flex" aria-label="Primary">
            {ROUTES.filter((r) => INLINE.includes(r.id)).map((r) => (
              <a key={r.id} href={r.href}>
                {r.label}
              </a>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 xl:ml-2">
            <button
              ref={triggerRef}
              type="button"
              className="ctl ctl-sm"
              aria-expanded={open}
              aria-controls="site-index"
              onClick={() => setOpen(true)}
            >
              <Icon name="menu" className="h-4 w-4" />
              <span>Index</span>
            </button>
            <a href={COGITA_PAGES.mine} className="act hidden sm:inline-flex" style={{ minHeight: 40, padding: '0 16px 0 18px' }}>
              Start mining
              <ActArrow />
            </a>
          </div>
        </div>
      </header>

      {open && (
        <div id="site-index" ref={panelRef} className="menu-panel" role="dialog" aria-modal="true" aria-label="Site index">
          <div className="wrap flex min-h-full flex-col pb-10">
            <div className="flex h-[var(--nav-h)] items-center justify-between">
              <span className="t-label">Index · every route on the network</span>
              <button type="button" className="ctl ctl-sm" onClick={() => setOpen(false)}>
                <Icon name="close" className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>
            <div className="grid12 mt-6 flex-1 gap-y-10">
              <nav className="col-span-4 lg:col-span-8" aria-label="All pages">
                {ROUTES.map((r, i) => (
                  <a
                    key={r.id}
                    href={r.href}
                    className="idx-link"
                    onClick={() => setOpen(false)}
                    {...(r.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    <span className="n">{String(i + 1).padStart(2, '0')}</span>
                    <span className="w">
                      <span className="b">{r.label}</span>
                    </span>
                    <span className="hidden text-right text-[var(--step-small)] text-[var(--fg-3)] sm:block">
                      {r.note}
                      {r.external ? ' ↗' : ''}
                    </span>
                  </a>
                ))}
              </nav>
              <aside className="col-span-4 flex flex-col gap-8 lg:col-span-3 lg:col-start-10">
                <div>
                  <p className="t-label">On this page</p>
                  <ul className="mt-3 grid gap-1 text-[var(--step-small)]">
                    {CHAPTERS.map((c) => (
                      <li key={c.id}>
                        <a className="link link-quiet" href={`#${c.id}`} onClick={() => setOpen(false)}>
                          <span className="t-data text-[var(--fg-4)]">{c.n}</span> {c.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="grid gap-2">
                  <p className="t-label">Preferences</p>
                  <button type="button" className="ctl justify-between" onClick={onToggleTheme} aria-pressed={theme === 'light'}>
                    <span>Light edition</span>
                    <span className="t-data text-[var(--step-micro)]">{theme === 'light' ? 'ON' : 'OFF'}</span>
                  </button>
                  <button
                    type="button"
                    className="ctl justify-between"
                    onClick={() => setPaused(!paused)}
                    aria-pressed={paused}
                    disabled={reduced}
                    title={reduced ? 'Your system asks for reduced motion, so motion is already off' : undefined}
                  >
                    <span>Pause motion</span>
                    <span className="t-data text-[var(--step-micro)]">{reduced || paused ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export const CHAPTERS = [
  { id: 'top', n: '00', label: 'Cogito' },
  { id: 'why', n: '01', label: 'Why it exists' },
  { id: 'proof-of-thought', n: '02', label: 'Proof of Thought' },
  { id: 'network', n: '03', label: 'The chain, now' },
  { id: 'agents', n: '04', label: 'AI agents' },
  { id: 'validators', n: '05', label: 'Validators' },
  { id: 'post-quantum', n: '06', label: 'Post-quantum' },
  { id: 'season-1', n: '07', label: 'Season 1' },
  { id: 'roadmap', n: '08', label: 'Roadmap' },
  { id: 'start-mining', n: '09', label: 'Begin' },
  { id: 'faq', n: '10', label: 'Questions' },
];

/** Vertical chapter rail on wide screens: where you are, and a way to jump. */
export function ChapterRail() {
  const [active, setActive] = useState('top');
  useEffect(() => {
    const els = CHAPTERS.map((c) => document.getElementById(c.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(e.target.id);
        });
      },
      { rootMargin: '-45% 0px -54% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <nav className="rail" aria-label="Chapters">
      {CHAPTERS.map((c) => (
        <a key={c.id} href={`#${c.id}`} aria-current={active === c.id ? 'true' : undefined} title={c.label}>
          <span>{c.n}</span>
          <span className="sr-only">{c.label}</span>
        </a>
      ))}
    </nav>
  );
}
