import { useEffect, useState } from 'react';
import { Github, Menu, Moon, Sun, X } from 'lucide-react';
import { COGITA_DOCS, COGITA_PAGES } from '../data/cogitaData';
import type { ThemeMode } from '../hooks/useTheme';

interface NavItem {
  id: string;
  label: string;
  href: string;
  external?: boolean;
  isActive?: boolean;
  icon?: 'github';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'mine', label: 'Mine', href: COGITA_PAGES.mine, external: true },
  { id: 'scan', label: 'Scan', href: COGITA_PAGES.scan, external: true },
  { id: 'points', label: 'Points', href: COGITA_PAGES.points, external: true },
  { id: 'validators', label: 'Validators', href: COGITA_PAGES.validators, external: true },
  { id: 'roadmap', label: 'Roadmap', href: COGITA_PAGES.roadmap, external: true },
  { id: 'howto', label: 'How-to', href: COGITA_DOCS.userGuide, external: true },
  { id: 'whitepaper', label: 'Whitepaper', href: COGITA_DOCS.whitepaper, external: true },
  { id: 'github', label: 'GitHub', href: COGITA_DOCS.github, external: true, icon: 'github' },
];

interface NavbarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function Navbar({ theme, onToggleTheme }: NavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-5">
      <div
        className={`mx-auto flex max-w-[1320px] items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 transition-all duration-300 sm:px-4 lg:gap-5 ${
          scrolled
            ? 'cg-glass-strong border-[var(--cg-glass-edge)] shadow-[0_18px_50px_-24px_rgba(0,0,0,0.65)]'
            : 'border-transparent bg-transparent'
        }`}
      >
        {/* Brand mark */}
        <a
          href="#top"
          className="flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg text-[var(--cg-text)]"
          aria-label="Cogita Chain home"
        >
          <img
            src={theme === 'dark' ? '/brand/logo-160.png' : '/brand/logo-light-160.png'}
            alt=""
            width={36}
            height={36}
            className="h-9 w-9 object-contain drop-shadow-[0_0_12px_rgba(232,23,93,0.45)]"
          />
          <img
            src="/brand/wordmark.png"
            alt="Cogita Chain"
            width={150}
            height={19}
            className="h-[15px] w-auto object-contain sm:h-[17px]"
          />
        </a>

        {/* Full Cogita Chain Navigation Menu */}
        <nav
          className="hidden items-center gap-1 rounded-xl px-1 lg:flex"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={item.href}
              {...(item.external
                ? { target: '_blank', rel: 'noopener noreferrer' }
                : {})}
              aria-current={item.isActive ? 'page' : undefined}
              className={`group relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 hover:bg-[var(--cg-glass-hi)] xl:px-3 xl:text-[14px] ${
                item.isActive
                  ? 'text-[var(--cg-text)]'
                  : 'text-[var(--cg-muted)] hover:text-[var(--cg-text)]'
              }`}
            >
              {item.icon === 'github' && (
                <Github className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
              <span
                aria-hidden="true"
                className={`absolute inset-x-3 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-[#ff5c94] to-[#e8175d] transition-transform duration-200 ${
                  item.isActive
                    ? 'scale-x-100'
                    : 'origin-left scale-x-0 group-hover:scale-x-100'
                }`}
              />
            </a>
          ))}
        </nav>

        {/* Actions: Theme Toggle + Primary CTA + Mobile drawer toggle */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl text-[var(--cg-text)] transition-colors hover:border-[#e8175d]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8175d]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-[#ffb86b]" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-[#6d28d9]" aria-hidden="true" />
            )}
          </button>

          <a
            href={COGITA_PAGES.mine}
            target="_blank"
            rel="noopener noreferrer"
            className="cg-btn-primary hidden min-h-[42px] shrink-0 items-center whitespace-nowrap rounded-xl px-5 py-2 text-sm font-bold sm:inline-flex"
          >
            Start Mining
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl text-[var(--cg-text)] lg:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet navigation drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="cg-glass-strong mx-auto mt-2 max-w-[1320px] rounded-2xl px-4 py-4 lg:hidden"
        >
          <nav className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={item.href}
                {...(item.external
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-[44px] items-center gap-2 rounded-lg px-3 font-mono text-sm font-medium transition-colors ${
                  item.isActive
                    ? 'border border-[#e8175d]/50 bg-[var(--cg-panel)] text-[var(--cg-text)]'
                    : 'text-[var(--cg-muted)] hover:bg-[var(--cg-panel)] hover:text-[var(--cg-text)]'
                }`}
              >
                {item.icon === 'github' && (
                  <Github className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>{item.label}</span>
              </a>
            ))}
          </nav>
          <a
            href={COGITA_PAGES.mine}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMobileOpen(false)}
            className="cg-btn-primary mt-3 flex min-h-[44px] items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold"
          >
            Start Mining
          </a>
        </div>
      )}
    </header>
  );
}
