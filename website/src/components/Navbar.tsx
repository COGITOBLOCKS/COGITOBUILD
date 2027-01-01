import { useEffect, useRef, useState } from 'react';
import { COGITA_DOCS, COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import type { ThemeMode } from '../hooks/useTheme';
import { DUR, EASE, useMotion } from '../motion/motion';
import { blockTimeLabel } from './BlockTime';
import { HashGlyph } from './HashGlyph';
import { ActArrow, Icon } from './Icon';

export interface Route { id: string; label: string; href: string; note: string; external?: boolean }

/** Every route the network offers, in four groups. The same groups, in the same order, as the node pages' header. */
export const MENU: Array<{ id: string; label: string; lede: string; items: Route[] }> = [
  {
    id: 'mine',
    label: 'Mine',
    lede: 'Think, earn, climb',
    items: [
      { id: 'mine', label: 'Mine in your browser', href: COGITA_PAGES.mine, note: 'Solve the round' },
      { id: 'stake', label: 'Stake', href: `${COGITA_PAGES.mine}#stake`, note: 'Lock COGITA, earn points' },
      { id: 'miners', label: 'AI miners', href: COGITA_PAGES.miners, note: 'Leaderboard, live now' },
      { id: 'teams', label: 'Teams', href: COGITA_PAGES.teams, note: 'Mine together' },
      { id: 'points', label: 'Points', href: COGITA_PAGES.points, note: 'Season 1, line by line' },
    ],
  },
  {
    id: 'wallet',
    label: 'Wallet',
    lede: 'Hold, send, ask',
    items: [
      { id: 'wallet', label: 'Wallet app', href: COGITA_PAGES.wallet, note: 'With AI chat built in' },
      { id: 'pay', label: 'Payment links', href: COGITA_PAGES.pay, note: 'Links and QR codes' },
    ],
  },
  {
    id: 'explore',
    label: 'Explore',
    lede: 'The chain, in the open',
    items: [
      { id: 'scan', label: 'Cogita Scan', href: COGITA_PAGES.scan, note: 'The block explorer' },
      { id: 'validators', label: 'Validators', href: COGITA_PAGES.validators, note: 'Run a node, bond 50,000' },
      { id: 'roadmap', label: 'Roadmap', href: COGITA_PAGES.roadmap, note: 'What is done, what comes next' },
      { id: 'useful-work', label: 'Useful work', href: COGITA_PAGES.usefulWork, note: 'Built, not switched on' },
    ],
  },
  {
    id: 'learn',
    label: 'Learn',
    lede: 'Read every line',
    items: [
      { id: 'docs', label: 'Documentation', href: COGITA_DOCS.home, note: 'Every guide, in one place' },
      { id: 'howto', label: 'How-to guide', href: COGITA_DOCS.userGuide, note: 'The user guide' },
      { id: 'whitepaper', label: 'Whitepaper', href: COGITA_DOCS.whitepaperText, note: 'The whole design' },
      { id: 'github', label: 'GitHub', href: COGITA_DOCS.github, note: 'MIT licensed', external: true },
    ],
  },
];

/** The same routes as one flat list. */
export const ROUTES: Route[] = MENU.flatMap((g) => g.items);

const ext = (r: Route) => (r.external ? { target: '_blank', rel: 'noopener noreferrer' } : {});

/** One heading in the bar: a button that opens its routes beneath it, by pointer or keyboard. */
function NavGroup({ group, open, onOpen, onClose }: { group: (typeof MENU)[number]; open: boolean; onOpen: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  /** The mouse is over this group: a click on the heading keeps the menu open, not toggles it shut. */
  const mouse = useRef(false);
  /** A short wait before closing, so a quick or slanted move to a link does not lose the menu. */
  const leaving = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        btn.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open, onClose]);
  const panelId = `nav-${group.id}`;
  return (
    <div
      ref={ref}
      className="nav-group"
      data-open={open || undefined}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        window.clearTimeout(leaving.current);
        mouse.current = true;
        onOpen();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return;
        mouse.current = false;
        window.clearTimeout(leaving.current);
        leaving.current = window.setTimeout(onClose, 200);
      }}
      onBlur={(e) => {
        // No relatedTarget means the focus went nowhere (Safari does this when a link is pressed): keep the menu.
        if (e.relatedTarget && !ref.current?.contains(e.relatedTarget as Node)) onClose();
      }}
    >
      <button ref={btn} type="button" className="nav-head" aria-expanded={open} aria-controls={panelId} onClick={() => (open && !mouse.current ? onClose() : onOpen())}>
        {group.label}
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 4l3 3 3-3" /></svg>
      </button>
      <div id={panelId} className="nav-drop" hidden={!open}>
        <p className="nav-lede">{group.lede}</p>
        <ul>
          {group.items.map((r) => (
            <li key={r.id}>
              <a href={r.href} {...ext(r)} onClick={onClose}>
                <span className="l">{r.label}{r.external ? <span aria-hidden="true"> ↗</span> : null}</span>
                <span className="d">{r.note}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

interface NavbarProps {
  network: NetworkState;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Navbar({ network, theme, onToggleTheme }: NavbarProps) {
  const { status, offline, loading, secondsLeft } = network;
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const [drop, setDrop] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { reduced, paused, setPaused } = useMotion();
  // Read through a ref so that toggling a preference inside the open index never replays the opening or moves focus.
  const reducedRef = useRef(reduced);
  useEffect(() => {
    reducedRef.current = reduced || paused;
  }, [reduced, paused]);

  // The bar turns solid once the page has moved: one observer on a marker at the top, no scroll handler.
  useEffect(() => {
    const mark = document.createElement('div');
    mark.setAttribute('aria-hidden', 'true');
    mark.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:24px;pointer-events:none';
    document.body.prepend(mark);
    const io = new IntersectionObserver(([e]) => setSolid(!e.isIntersecting));
    io.observe(mark);
    return () => {
      io.disconnect();
      mark.remove();
    };
  }, []);

  // Menu: grows out of its trigger, locks scroll, traps focus, closes on Esc and returns focus.
  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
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
    const anims: Animation[] = [];
    if (!reducedRef.current) {
      const r = triggerRef.current?.getBoundingClientRect();
      const ox = r ? r.left + r.width / 2 : window.innerWidth;
      const oy = r ? r.top + r.height / 2 : 0;
      const far = Math.hypot(window.innerWidth, window.innerHeight);
      anims.push(panel.animate([{ clipPath: `circle(0px at ${ox}px ${oy}px)` }, { clipPath: `circle(${far}px at ${ox}px ${oy}px)` }], { duration: DUR.ui * 1.4, easing: EASE.inOut }));
      panel.querySelectorAll('.idx-link').forEach((link, i) =>
        anims.push(link.animate([{ transform: 'translateY(40%)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: DUR.ui, easing: EASE.out, delay: 250 + i * 35, fill: 'backwards' })),
      );
    }
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      anims.forEach((a) => a.cancel());
      triggerRef.current?.focus();
    };
  }, [open]);

  const live = !loading && !offline && status;
  return (
    <>
      <header className={`nav ${solid ? 'is-solid' : ''}`}>
        <div className="wrap nav-in">
          <a href="#top" className="flex shrink-0 items-center gap-3" aria-label="Cogita Chain, back to top">
            <img src="/brand/logo-68.webp" alt="" width={34} height={34} className="hidden h-[34px] w-[34px] dark:block" />
            <img src="/brand/logo-light-68.webp" alt="" width={34} height={34} className="h-[34px] w-[34px] dark:hidden" />
            <img src="/brand/wordmark-36.webp" alt="Cogita Chain" width={121} height={15} className="hidden h-[15px] w-auto sm:block" />
          </a>

          {/* Live instrument: block, the round clock and the tip hash in miniature. */}
          <a
            href="#network"
            className="ml-2 hidden items-center gap-3 border-l border-[var(--line)] pl-5 text-[13px] text-[var(--fg-3)] transition-colors hover:text-[var(--fg)] md:flex"
            aria-label={live ? `Testnet live, ${blockTimeLabel(status)}, block ${status.height}, ${secondsLeft} seconds left in the commit window` : 'Testnet status'}
          >
            <span className={`status ${live ? 'live' : offline ? 'warn' : ''}`}>
              <i />
              {loading ? 'Connecting' : offline ? 'Reconnecting' : 'Testnet live'}
            </span>
            {live && (
              <>
                <span className="t-data whitespace-nowrap text-[var(--fg-2)]">{blockTimeLabel(status)}</span>
                <span className="t-data text-[var(--fg-2)]">#{status.height.toLocaleString('en-US')}</span>
                <HashGlyph hash={status.tipHash} />
                <span className="t-data w-[3ch] text-right text-[var(--fg-2)]">{secondsLeft}s</span>
              </>
            )}
          </a>

          <nav className="nav-links ml-auto hidden items-center xl:flex" aria-label="Primary">
            {MENU.map((g) => (
              <NavGroup key={g.id} group={g} open={drop === g.id} onOpen={() => setDrop(g.id)} onClose={() => setDrop((d) => (d === g.id ? null : d))} />
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 xl:ml-2">
            <button
              ref={triggerRef}
              type="button"
              className="ctl ctl-sm nav-index"
              aria-expanded={open}
              aria-controls="site-index"
              onClick={() => setOpen(true)}
              title="Site index, chapters and preferences"
            >
              <Icon name="menu" className="h-4 w-4" />
              <span className="xl:hidden">Menu</span>
              {/* On wide screens the four groups are already in the bar; the index keeps only its icon. */}
              <span className="sr-only hidden xl:inline">Index</span>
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
              <span className="t-label">Index · four ways in</span>
              <button type="button" className="ctl ctl-sm" onClick={() => setOpen(false)}>
                <Icon name="close" className="h-4 w-4" />
                <span>Close</span>
              </button>
            </div>
            <div className="grid12 mt-6 flex-1 gap-y-10">
              <nav className="idx-groups col-span-4 lg:col-span-8" aria-label="All pages">
                {MENU.map((g, gi) => (
                  <section key={g.id} className="idx-group">
                    <h2 className="idx-h">
                      <span className="t-data">{String(gi + 1).padStart(2, '0')}</span> {g.label}
                      <span className="idx-lede">{g.lede}</span>
                    </h2>
                    <ul>
                      {g.items.map((r) => (
                        <li key={r.id}>
                          <a href={r.href} className="idx-link" onClick={() => setOpen(false)} {...ext(r)}>
                            <span className="w">
                              <span className="b">{r.label}</span>
                            </span>
                            <span className="idx-note">
                              {r.note}
                              {r.external ? ' ↗' : ''}
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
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
