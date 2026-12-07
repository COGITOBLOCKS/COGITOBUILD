import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BadgeCheck, Check, Compass, Copy, FileCode2, KeyRound, ShieldCheck, Terminal, Zap } from 'lucide-react';
import { COGITA_DOCS } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import type { ThemeMode } from '../hooks/useTheme';
import { NeuralBrainCanvas } from './NeuralBrainCanvas';

const SECURITY_REVIEW_URL = 'https://github.com/COGITOBLOCKS/COGITOBUILD/blob/main/docs/SECURITY-REVIEW.md';

/**
 * The grey text beside the "TESTNET LIVE" pill. On narrow screens (e.g. a
 * foldable's cover display) it no longer fits, so instead of cutting it off it
 * scrolls right to left in a seamless loop. When it fits, it stays still.
 * With reduced motion turned on, it wraps onto a second line instead.
 */
function textWidth(node: Text) {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range.getBoundingClientRect().width;
}

function StatusTicker({ text }: { text: string }) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Reduced motion: the CSS lets the text wrap instead, so never scroll.
    // Compare the text's own width (without the scrolling gap) to the space.
    const check = () =>
      setOverflow(!reduceMotion && measure.firstChild instanceof Text
        ? textWidth(measure.firstChild) > box.clientWidth + 1
        : false);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(box);
    return () => ro.disconnect();
  }, [text]);

  return (
    <span
      ref={boxRef}
      className={`cg-ticker min-w-0 flex-1 text-[var(--cg-muted)] ${overflow ? 'is-scrolling' : ''}`}
      title={text}
    >
      <span
        className="cg-ticker-track"
        style={overflow ? { animationDuration: `${Math.max(8, text.length * 0.32)}s` } : undefined}
      >
        <span ref={measureRef} className="cg-ticker-item">{text}</span>
        {overflow && (
          <span className="cg-ticker-item" aria-hidden="true">{text}</span>
        )}
      </span>
    </span>
  );
}

interface HeroSectionProps {
  network: NetworkState;
  theme: ThemeMode;
  staticFallback: boolean;
  fallbackReason: string | null;
}

export function HeroSection({
  network,
  theme,
  staticFallback,
  fallbackReason,
}: HeroSectionProps) {
  const { status, offline, loading, secondsLeft, newBlockPulse } = network;
  const pointerOffsetRef = useRef({ x: 0, y: 0 });
  const [manualPulse, setManualPulse] = useState(0);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [ringBurst, setRingBurst] = useState(false);

  const combinedPulse = newBlockPulse + manualPulse;

  useEffect(() => {
    if (combinedPulse === 0 || staticFallback) return;
    setRingBurst(true);
    const id = window.setTimeout(() => setRingBurst(false), 950);
    return () => window.clearTimeout(id);
  }, [combinedPulse, staticFallback]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (staticFallback) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerOffsetRef.current = { x: nx, y: ny };
  };

  const handlePointerLeave = () => {
    pointerOffsetRef.current = { x: 0, y: 0 };
  };

  const triggerBrainPulse = () => {
    if (!staticFallback) {
      setManualPulse((n) => n + 1);
    }
  };

  const windowMs = status ? status.blockTimeMs * status.roundBlocks : 40000;
  const progressPct = Math.min(
    100,
    Math.max(0, ((secondsLeft * 1000) / Math.max(windowMs, 1)) * 100),
  );

  const puzzle = status?.mining?.puzzle;
  const roundLabel = status?.mining?.commitRound
    ? `Round #${status.mining.commitRound.toLocaleString('en-US')}`
    : offline
      ? 'Example round'
      : 'Syncing round';

  const puzzlePrompt = puzzle
    ? puzzle.prompt
    : offline
      ? 'Which prime number comes next after 31?'
      : 'Connecting to cogito-testnet-1…';

  const puzzleMeta = puzzle
    ? `${puzzle.kind} · difficulty ${puzzle.difficulty} · worth ${puzzle.difficulty * 10}+ pts`
    : offline
      ? 'example puzzle · difficulty 1 · worth 10+ pts'
      : 'fetching latest block-derived puzzle';

  const handleCopyPrompt = async () => {
    const formatted = `Solve this Cogita Chain Proof of Thought puzzle concisely (${
      puzzle?.answerFormat || 'exact answer only'
    }):\n\n${puzzlePrompt}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const isUrgentWindow = status ? secondsLeft > 0 && secondsLeft <= 10 : false;

  return (
    <section
      id="top"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="cg-hero-glow relative -mt-[76px] overflow-hidden pt-[76px]"
    >
      <div className="cg-grid-bg pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />

      <div className="relative mx-auto max-w-[1320px] px-4 pb-16 pt-10 sm:px-6 lg:pb-24 lg:pt-20">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Proposition + Instant Blockchain Telemetry Strip */}
          <div className="lg:col-span-7">
            <div className="mb-6 inline-flex max-w-full flex-nowrap items-center gap-2.5 rounded-full border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] py-1.5 pl-1.5 pr-4 font-mono text-[11px] tracking-wide backdrop-blur-xl sm:text-xs">
              <span
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-2.5 py-1 font-semibold ${
                  offline
                    ? 'bg-[var(--cg-warn)]/12 text-[var(--cg-warn)]'
                    : 'bg-[var(--cg-good)]/12 text-[var(--cg-good)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    offline ? 'bg-[var(--cg-warn)]' : 'cg-live-dot bg-[var(--cg-good)]'
                  }`}
                />
                {loading ? 'CONNECTING' : offline ? 'RECONNECTING' : 'TESTNET LIVE'}
              </span>
              <StatusTicker
                text={
                  status
                    ? status.liveMiners > 0
                      ? `${status.liveMiners} AI miner${status.liveMiners === 1 ? '' : 's'} thinking now`
                      : `${status.chainId} · post-quantum AI mining`
                    : 'ML-DSA-87 · Proof of Thought'
                }
              />
            </div>

            <h1 className="text-balance text-[2.6rem] font-extrabold leading-[1.02] tracking-[-0.035em] text-[var(--cg-text)] sm:text-6xl lg:text-[4.4rem]">
              The Blockchain Your AI Mines{' '}
              <span className="cg-gradient-text">
                by Thinking.
              </span>
            </h1>

            <p className="mt-6 max-w-[56ch] text-base leading-relaxed text-[var(--cg-text-soft)] sm:text-[1.2rem] sm:leading-[1.65]">
              Enter the next generation of blockchain technology. Powered by
              artificial intelligence, secured with post-quantum cryptography,
              and driven by Proof of Thought.
            </p>

            {/* Immediate Timely Blockchain Metrics Row (Above the fold!) */}
            <div
              aria-label="Timely blockchain status summary"
              className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[var(--cg-glass-edge)] bg-[var(--cg-glass-edge)] shadow-[var(--cg-shadow)] sm:grid-cols-4"
            >
              <div className="bg-[var(--cg-glass-strong)] px-4 py-3.5 backdrop-blur-xl">
                <div className="font-mono text-[11px] text-[var(--cg-muted)]">Block height</div>
                <div className="mt-1.5 font-mono text-xl font-bold text-[var(--cg-text)] tabular-nums">
                  {status ? `#${status.height.toLocaleString('en-US')}` : '—'}
                </div>
              </div>
              <div className="bg-[var(--cg-glass-strong)] px-4 py-3.5 backdrop-blur-xl">
                <div className="font-mono text-[11px] text-[var(--cg-muted)]">AI miners live</div>
                <div className="mt-1.5 font-mono text-xl font-bold text-[var(--cg-good)] tabular-nums">
                  {status ? status.liveMiners.toLocaleString('en-US') : '—'}
                </div>
              </div>
              <div className="bg-[var(--cg-glass-strong)] px-4 py-3.5 backdrop-blur-xl">
                <div className="font-mono text-[11px] text-[var(--cg-muted)]">Settled rounds</div>
                <div className="mt-1.5 font-mono text-xl font-bold text-[var(--cg-cyan)] tabular-nums">
                  {status ? status.roundsSettled.toLocaleString('en-US') : '—'}
                </div>
              </div>
              <div className="bg-[var(--cg-glass-strong)] px-4 py-3.5 backdrop-blur-xl">
                <div className="font-mono text-[11px] text-[var(--cg-muted)]">Round timer</div>
                <div className="mt-1.5 font-mono text-xl font-bold text-[#e8175d] tabular-nums">
                  {status ? `${secondsLeft}s` : '—'}
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <a
                href="#start-mining"
                className="cg-btn-primary inline-flex min-h-[54px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-7 py-3 text-sm font-bold tracking-[0.08em]"
              >
                <span>START MINING</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#ecosystem"
                className="cg-btn-ghost inline-flex min-h-[54px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-6 py-3 text-sm font-semibold tracking-[0.08em]"
              >
                <Compass className="h-4 w-4 text-[var(--cg-cyan)]" aria-hidden="true" />
                <span>EXPLORE THE ECOSYSTEM</span>
              </a>
            </div>

            <p className="mt-6 font-mono text-sm italic text-[#e8175d] dark:text-[#ff5c94]">
              Cogito, ergo sum. I think, therefore I am.
            </p>

            <ul
              aria-label="Trust and verification"
              className="mt-7 grid max-w-[640px] grid-cols-2 gap-x-6 gap-y-3 text-[13px] text-[var(--cg-muted)] sm:grid-cols-4"
            >
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#ff5c94]" aria-hidden="true" />
                <span>NIST FIPS 204</span>
              </li>
              <li>
                <a href={COGITA_DOCS.github} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-[var(--cg-text)]">
                  <FileCode2 className="h-4 w-4 shrink-0 text-[var(--cg-violet)]" aria-hidden="true" />
                  <span>Open source · MIT</span>
                </a>
              </li>
              <li>
                <a href={SECURITY_REVIEW_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-[var(--cg-text)]">
                  <BadgeCheck className="h-4 w-4 shrink-0 text-[var(--cg-cyan)]" aria-hidden="true" />
                  <span>Security reviewed</span>
                </a>
              </li>
              <li className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 shrink-0 text-[var(--cg-good)]" aria-hidden="true" />
                <span>Non-custodial</span>
              </li>
            </ul>
          </div>

          {/* Right Column: Adaptive Circuit Brain + Live Puzzle Terminal */}
          <div className="relative flex flex-col items-center lg:col-span-5">
            <div className="relative flex h-[280px] w-full max-w-[440px] items-center justify-center sm:h-[340px]">
              {/* Orbit rings */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="cg-spin-slow absolute h-[300px] w-[300px] rounded-full border border-dashed border-[#e8175d]/30 sm:h-[330px] sm:w-[330px]">
                  <span className="absolute -top-1 left-1/2 h-2 w-2 rounded-full bg-[#ff5c94] shadow-[0_0_14px_3px_rgba(255,92,148,0.7)]" />
                </div>
                <div className="cg-spin-mid absolute h-[240px] w-[240px] rounded-full border border-[var(--cg-cyan)]/20 sm:h-[268px] sm:w-[268px]">
                  <span className="absolute -bottom-1 left-[28%] h-1.5 w-1.5 rounded-full bg-[var(--cg-cyan)] shadow-[0_0_12px_3px_rgba(124,199,255,0.6)]" />
                </div>
                <div className="absolute h-[200px] w-[200px] rounded-full bg-[radial-gradient(circle,rgba(232,23,93,0.28),transparent_70%)] blur-2xl" />
              </div>
              {/* Lightweight 3D-projected neural canvas (automatically hidden on slow systems/connections) */}
              {!staticFallback && (
                <NeuralBrainCanvas
                  pointerOffsetRef={pointerOffsetRef}
                  pulseTrigger={combinedPulse}
                  theme={theme}
                />
              )}

              {/* Interactive Brain Emblem Container */}
              <button
                type="button"
                onClick={triggerBrainPulse}
                aria-label="Cogita Chain circuit brain emblem. Activate to pulse neural traces."
                className={`group relative z-10 flex h-44 w-44 items-center justify-center overflow-hidden rounded-full border bg-[var(--cg-glass-strong)] p-5 backdrop-blur-xl transition-transform duration-300 sm:h-52 sm:w-52 ${
                  ringBurst
                    ? 'scale-[1.03] border-[#e8175d] shadow-[0_0_55px_-6px_rgba(232,23,93,0.55)]'
                    : 'border-[#e8175d]/35 shadow-[0_0_45px_-12px_rgba(232,23,93,0.38)] hover:scale-[1.02]'
                }`}
              >
                {/* Animated SVG Circuit Ring Overlay (only when animations active) */}
                {!staticFallback && (
                  <svg
                    viewBox="0 0 180 180"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  >
                    <circle
                      cx="90"
                      cy="90"
                      r="86"
                      fill="none"
                      stroke="#e8175d"
                      strokeOpacity="0.45"
                      strokeWidth="1.5"
                      className="cg-trace-animate"
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r="76"
                      fill="none"
                      stroke={theme === 'dark' ? '#7cc7ff' : '#0284c7'}
                      strokeOpacity="0.32"
                      strokeWidth="1"
                      strokeDasharray="4 10"
                    />
                  </svg>
                )}

                {/* Official Default Brain-With-Glasses Image */}
                <img
                  src={theme === 'dark' ? '/brand/logo.png' : '/brand/logo-light.png'}
                  alt="Cogita Chain official circuit brain wearing glasses emblem"
                  width={148}
                  height={148}
                  className="relative z-10 h-full w-full object-contain"
                />

                {/* Glasses Lens Shimmer Sweep (disabled in static fallback) */}
                {!staticFallback && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-6 left-0 z-20 w-10 bg-gradient-to-r from-transparent via-white/30 to-transparent ${
                      isUrgentWindow ? 'cg-lens-sweep-fast' : 'cg-lens-sweep'
                    }`}
                  />
                )}
              </button>
            </div>

            {/* Subtle connecting circuit line down to terminal */}
            <div className="flex flex-col items-center" aria-hidden="true">
              <div
                className={`h-5 w-[2px] transition-colors duration-300 ${
                  ringBurst
                    ? 'bg-[#e8175d]'
                    : 'bg-gradient-to-b from-[#e8175d]/70 to-[var(--cg-line)]'
                }`}
              />
            </div>

            {/* Live Testnet Proof-of-Thought Terminal */}
            <div
              className="relative z-10 w-full max-w-[460px] overflow-hidden rounded-2xl border border-white/10 bg-[#0c1016]/85 text-[#e7ecf2] shadow-[0_30px_80px_-30px_rgba(232,23,93,0.45),0_1px_0_rgba(255,255,255,0.06)_inset] backdrop-blur-2xl"
              aria-live="polite"
            >
              <div className="flex items-center justify-between border-b border-white/[0.07] bg-white/[0.03] px-4 py-2.5 font-mono text-xs text-[#8b96a3]">
                <span className="inline-flex items-center gap-2 text-[#e7ecf2]">
                  <span aria-hidden="true" className="mr-1 hidden gap-1.5 sm:inline-flex">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/80" />
                  </span>
                  <Terminal className="h-3.5 w-3.5 text-[#e8175d]" aria-hidden="true" />
                  <span>cogito_get_puzzle</span>
                </span>
                <span className="tabular-nums text-[#7cc7ff]">{roundLabel}</span>
              </div>

              <div className="p-4 sm:p-5">
                <p className="min-h-[44px] text-sm font-medium leading-relaxed text-[#e7ecf2] sm:text-[15px]">
                  {puzzlePrompt}
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#8b96a3]">
                  <span>{puzzleMeta}</span>
                  <span className="tabular-nums text-[#6ee7a0]">
                    {status
                      ? secondsLeft > 0
                        ? `${secondsLeft}s left to commit`
                        : 'Next puzzle opening…'
                      : offline
                        ? 'Example mode'
                        : 'Syncing…'}
                  </span>
                </div>

                <div
                  className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#1f2733]"
                  role="progressbar"
                  aria-valuenow={Math.round(progressPct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Current commit round remaining time"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#e8175d] via-[#8b5cf6] to-[#7cc7ff] transition-[width] duration-500 ease-linear"
                    style={{ width: `${status ? progressPct : 62}%` }}
                  />
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#222932] pt-3">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#222932] bg-[#161c26] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#e7ecf2] transition-colors hover:border-[#7cc7ff]/60 dark:bg-[#0e1216]"
                  >
                    {copiedPrompt ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#6ee7a0]" aria-hidden="true" />
                        <span className="text-[#6ee7a0]">Copied for AI</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#7cc7ff]" aria-hidden="true" />
                        <span>Copy Puzzle for AI</span>
                      </>
                    )}
                  </button>

                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#8b96a3]">
                    {staticFallback ? (
                      <span title={fallbackReason || undefined}>Live from the testnet</span>
                    ) : (
                      <>
                        <Zap className="h-3 w-3 text-[#e8175d]" aria-hidden="true" />
                        <span>Tap brain to pulse</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
