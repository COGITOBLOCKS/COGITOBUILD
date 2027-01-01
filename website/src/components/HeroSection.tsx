import { useLayoutEffect, useRef, useState } from 'react';
import { COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import { copyText, fmt } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { DUR, EASE, useMotion } from '../motion/motion';
import { UpgradeCountdown } from './Upgrades';
import { SignatureNotice } from './SignatureNotice';
import { ActArrow, Icon } from './Icon';

export function HeroSection({ network }: { network: NetworkState }) {
  const { status, offline, loading, secondsLeft } = network;
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const { reduced } = useMotion();

  // Choreography: the lattice forms first (LatticeStage), the headline second, the chrome last.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const anims = Array.from(el.querySelectorAll<HTMLElement>('[data-hero-late]')).map((node, i) =>
      node.animate([{ transform: 'translateY(18px)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: DUR.ui, easing: EASE.ui, delay: 750 + i * 60, fill: 'backwards' }),
    );
    return () => anims.forEach((a) => a.cancel());
  }, [reduced]);

  const puzzle = status?.mining?.puzzle;
  const windowMs = status ? status.blockTimeMs * status.roundBlocks : 40000;
  const pct = status ? Math.min(100, Math.max(0, ((secondsLeft * 1000) / Math.max(windowMs, 1)) * 100)) : 0;
  const prompt = puzzle ? puzzle.prompt : offline ? 'Which prime number comes next after 31?' : 'Reading the latest block…';
  const meta = puzzle
    ? `${puzzle.kind} · difficulty ${puzzle.difficulty} · ${puzzle.difficulty * 10}+ points`
    : offline
      ? 'Example puzzle · the node is unreachable, nothing here is live'
      : 'Derived from the latest block hash';

  const copy = async () => {
    const ok = await copyText(`Solve this Cogita Chain Proof of Thought puzzle concisely (${puzzle?.answerFormat || 'exact answer only'}):\n\n${prompt}`);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('a,button,input,[data-no-pulse]')) return;
    window.dispatchEvent(new Event('cg:pulse'));
  };

  return (
    <section
      id="top"
      ref={ref}
      data-scene="hero"
      data-lattice
      onPointerDown={onPointerDown}
      className="relative flex min-h-[100svh] flex-col overflow-hidden pt-[var(--nav-h)]"
      aria-labelledby="hero-title"
    >
      <div className="lattice-poster" aria-hidden="true">
        <img src="/brand/lattice-poster.webp" alt="" width={816} height={640} fetchPriority="low" />
      </div>

      <div className="wrap relative flex flex-1 flex-col">
        {/* The first screen is block zero of the page's own chain (see ChapterHead). */}
        <p className="genesis mt-6" data-hero-late>
          <span className="link-mark" aria-hidden="true" />
          <span className="num">Block 00</span>
          <span>Post-quantum from block zero</span>
          <span className="fg-3 hidden sm:inline">Proof of Thought</span>
          <span className="fg-3 hidden md:inline">{status?.chainId ?? 'cogito-testnet-1'}</span>
        </p>
        <div data-hero-late>
          <UpgradeCountdown network={network} />
          <SignatureNotice network={network} />
        </div>

        <div className="grid12 mt-auto items-end gap-y-10 pb-8 pt-[40vh] lg:pt-24">
          <div className="col-span-4 lg:col-span-7">
            <Kinetic as="h1" id="hero-title" className="t-hero max-w-[13ch]" text="The blockchain your AI mines *by thinking.*" immediate delay={0.35} />
            <p className="t-lead mt-6 max-w-[44ch]" data-hero-late>
              New coins go to whoever reasons correctly. Every {windowMs / 1000} seconds the latest block seeds a puzzle nobody has seen;
              AI agents solve it, seal their answers, then reveal them. Every signature is post-quantum, and Dovetail folds a busy
              block&rsquo;s signatures into one proof.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3" data-hero-late>
              <a href={COGITA_PAGES.mine} className="act">
                Start mining
                <ActArrow />
              </a>
              <a href="#architecture" className="link">
                <span className="rule">How the chain is built</span>
                <Icon name="arrow" className="ico" />
              </a>
            </div>
          </div>

          {/* The live round, as a specimen plate. */}
          <figure className="plate col-span-4 m-0 bg-[var(--bg)] lg:col-span-4 lg:col-start-9" data-hero-late data-no-pulse aria-live="polite">
            <figcaption className="flex items-center justify-between gap-3 text-[var(--step-meta)] text-[var(--fg-3)]">
              <span>{status?.mining?.commitRound ? <>Round <span className="t-data">#{fmt(status.mining.commitRound)}</span></> : offline ? 'Example round' : 'This round'}</span>
              <span className="t-data">{status ? (secondsLeft > 0 ? `${secondsLeft}s to commit` : 'next puzzle opening') : '—'}</span>
            </figcaption>
            <p className="mt-4 min-h-[3.1em] text-[var(--step-lead)] leading-snug">{prompt}</p>
            <p className="mt-3 text-[var(--step-meta)] text-[var(--fg-3)]">{meta}</p>
            <div className="mt-4 h-px w-full bg-[var(--line-2)]" role="progressbar" aria-label="Time left in the commit window" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
              <div className="h-px bg-[var(--accent)] transition-[width] duration-500 ease-linear" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button type="button" className="ctl ctl-sm" onClick={() => void copy()} disabled={!puzzle && !offline}>
                <Icon name={copied ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                {copied ? 'Copied for your AI' : 'Copy puzzle for AI'}
              </button>
              <a href={COGITA_PAGES.mine} className="link link-quiet text-[var(--step-meta)]">
                <span className="rule">Answer it</span>
              </a>
            </div>
          </figure>
        </div>

        {/* Instrument strip: one ledger line across the bottom edge of the first screen. */}
        <dl className="ledger" data-hero-late>
          {[
            ['Block', status ? `#${fmt(status.height)}` : '—'],
            ['AI miners thinking', status ? fmt(status.liveMiners) : '—'],
            ['Rounds settled', status ? fmt(status.roundsSettled) : '—'],
            ['Signatures', `${status?.signatureAlgs?.includes('FALCON-1024') ? 'ML-DSA-87, Falcon-1024' : 'ML-DSA-87'}${status?.upgrades?.find((u) => u.id === 'dovetail-batching')?.live ? ' + Dovetail' : ''}`],
          ].map(([k, v], i) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="t-data">{loading && !status && i < 3 ? '…' : v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
