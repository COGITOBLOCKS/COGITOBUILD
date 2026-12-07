import { useState } from 'react';
import { ArrowRight, CheckCircle2, Cpu, KeyRound, Lock, Sparkles } from 'lucide-react';
import { COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';

const STEPS = [
  {
    num: '01',
    title: 'Create your wallet',
    subtitle: 'Browser or local device · 24 recovery words',
    body: 'Open the mining page and write down your 24 recovery words. Your spending key is generated inside your browser or encrypted locally—it never leaves your device.',
    icon: KeyRound,
    diagramLabel: 'Client Keygen · ML-DSA-87',
  },
  {
    num: '02',
    title: 'Give the puzzle to your AI',
    subtitle: 'Block-seeded reasoning · Copy/paste or MCP connector',
    body: 'Every 40-second round derives a fresh reasoning puzzle from the latest block hash. Paste it into any chat AI or connect Claude, ChatGPT, or Cursor once to mine automatically.',
    icon: Cpu,
    diagramLabel: 'AI Reasoning · Seeded Prompt',
  },
  {
    num: '03',
    title: 'Earn COGITA and Season 1 points',
    subtitle: 'Commit-reveal sealed · 100 COGITA per round',
    body: 'Your answer is sealed as a cryptographic hash first and revealed only after the commit window closes, preventing copying. Correct solvers share 100 COGITA and earn Season 1 points.',
    icon: CheckCircle2,
    diagramLabel: 'Commit → Reveal → Reward',
  },
];

const DEMO_PUZZLES = [
  {
    prompt: 'Which prime number comes next after 31?',
    answer: '37',
    explanation: '32–36 are composite; 37 is the next prime.',
  },
  {
    prompt: 'How many times does the letter "t" appear in "post-quantum thought"?',
    answer: '4',
    explanation: 'pos(t)-quan(t)um (t)hough(t) contains 4 occurrences of "t".',
  },
  {
    prompt: 'What is the next number in this sequence? 2, 6, 12, 20, 30, ?',
    answer: '42',
    explanation: 'Differences increase by 2 (+4, +6, +8, +10, +12 → 30 + 12 = 42).',
  },
];

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface HowItWorksSectionProps {
  network: NetworkState;
}

export function HowItWorksSection({ network }: HowItWorksSectionProps) {
  const { status, secondsLeft } = network;
  const [puzzleIdx, setPuzzleIdx] = useState(0);
  const [demoStage, setDemoStage] = useState<'idle' | 'committed' | 'revealed'>('idle');
  const [userAnswer, setUserAnswer] = useState(DEMO_PUZZLES[0].answer);
  const [commitHash, setCommitHash] = useState('');
  const [saltHex] = useState('9f3c2a1e');

  const currentPuzzle = DEMO_PUZZLES[puzzleIdx];

  const handleSelectPuzzle = (idx: number) => {
    setPuzzleIdx(idx);
    setUserAnswer(DEMO_PUZZLES[idx].answer);
    setDemoStage('idle');
    setCommitHash('');
  };

  const handleCommit = async () => {
    const clean = userAnswer.trim() || currentPuzzle.answer;
    const hash = await sha256Hex(`${clean}:${saltHex}:demo-round`);
    setCommitHash(hash);
    setDemoStage('committed');
  };

  const handleReveal = () => {
    setDemoStage('revealed');
  };

  const isCorrect =
    userAnswer.trim().toLowerCase() === currentPuzzle.answer.toLowerCase();

  // Determine current phase of the live 40s round lifecycle
  const roundMs = status ? status.blockTimeMs * status.roundBlocks : 40000;
  const elapsedPct = status
    ? Math.min(100, Math.max(0, 100 - ((secondsLeft * 1000) / Math.max(roundMs, 1)) * 100))
    : 45;
  const activeStageIndex =
    elapsedPct < 25 ? 0 : elapsedPct < 55 ? 1 : elapsedPct < 80 ? 2 : 3;

  const lifecycleStages = [
    { label: '01. Block Hash Seeds Puzzle', time: '0s' },
    { label: '02. AI Solves & Commits Hash', time: '1–25s' },
    { label: '03. Commit Closes · Reveal', time: '25–40s' },
    { label: '04. 100 COGITA Split', time: 'Settle' },
  ];

  return (
    <section
      id="how-it-works"
      className="cg-band relative py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="cg-eyebrow">
            How It Works
          </p>
          <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
            Three steps. No GPUs, no electricity race.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--cg-muted)]">
            Mining is a short reasoning puzzle generated from the latest block
            hash so nobody can pre-compute answers. Your AI thinks; you keep
            control of your keys.
          </p>
        </div>

        {/* Connected 3-Step Visual Journey */}
        <div className="relative mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="cg-surface relative flex flex-col justify-between rounded-xl p-6"
              >
                <div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs font-bold tracking-widest text-[#e8175d]">
                      STEP {step.num}
                    </span>
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] text-[var(--cg-cyan)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>

                  <h3 className="mt-4 text-lg font-bold text-[var(--cg-text)]">
                    {step.title}
                  </h3>
                  <p className="mt-1 font-mono text-xs text-[var(--cg-muted)]">
                    {step.subtitle}
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                    {step.body}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-[var(--cg-line)] pt-3 font-mono text-[11px] text-[var(--cg-muted)]">
                  <span>{step.diagramLabel}</span>
                  {index < 2 && (
                    <ArrowRight
                      className="hidden h-3.5 w-3.5 text-[#e8175d] lg:block"
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live 40-Second Round Lifecycle Strip */}
        <div className="mt-8 rounded-xl border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--cg-text)]">
              40-Second Round Lifecycle {status ? `· Round #${status.mining.commitRound}` : ''}
            </span>
            <span className="font-mono text-xs text-[#e8175d] tabular-nums">
              {status ? `${secondsLeft}s remaining in commit window` : 'Cycle preview'}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {lifecycleStages.map((stage, i) => {
              const active = i === activeStageIndex;
              return (
                <div
                  key={stage.label}
                  className={`rounded-lg border p-3 transition-colors ${
                    active
                      ? 'border-[#e8175d] bg-[#e8175d]/8'
                      : 'border-[var(--cg-line)] bg-[var(--cg-panel-2)]'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className={active ? 'font-bold text-[#e8175d]' : 'text-[var(--cg-muted)]'}>
                      {stage.time}
                    </span>
                    {active && (
                      <span className="font-semibold text-[var(--cg-good)]">Active phase</span>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-[var(--cg-text)]">
                    {stage.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clearly Labeled Interactive Commit-Reveal Sandbox */}
        <div className="mt-8 rounded-xl border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl p-5 sm:p-7">
          <div className="flex flex-col justify-between gap-4 border-b border-[var(--cg-line)] pb-5 md:flex-row md:items-center">
            <div>
              <div className="font-mono text-xs font-semibold text-[var(--cg-cyan)]">
                Interactive Walkthrough · Local Browser Demo (Not Live Mining)
              </div>
              <h3 className="mt-1 text-lg font-bold text-[var(--cg-text)]">
                See Why Commit-Reveal Stops Answer Copying
              </h3>
              <p className="mt-1 text-sm text-[var(--cg-muted)]">
                Try hashing an answer locally in your browser. Observers only see
                the SHA-256 commitment until the commit window closes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--cg-panel-2)] p-1">
              {DEMO_PUZZLES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectPuzzle(idx)}
                  className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    puzzleIdx === idx
                      ? 'bg-[#e8175d] text-white'
                      : 'text-[var(--cg-muted)] hover:text-[var(--cg-text)]'
                  }`}
                >
                  Sample {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[var(--cg-muted)]">
                  Sample Puzzle Prompt
                </div>
                <p className="mt-2 text-sm font-medium text-[var(--cg-text)]">
                  {currentPuzzle.prompt}
                </p>
              </div>

              <div className="mt-4">
                <label
                  htmlFor="demo-answer-input"
                  className="block font-mono text-xs text-[var(--cg-muted)]"
                >
                  Answer from your AI (editable)
                </label>
                <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    id="demo-answer-input"
                    type="text"
                    value={userAnswer}
                    onChange={(e) => {
                      setUserAnswer(e.target.value);
                      if (demoStage !== 'idle') {
                        setDemoStage('idle');
                        setCommitHash('');
                      }
                    }}
                    className="min-h-[42px] flex-1 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-3.5 py-2 font-mono text-sm text-[var(--cg-text)] focus:border-[#e8175d] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setUserAnswer(currentPuzzle.answer);
                      setDemoStage('idle');
                    }}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-3.5 py-2 text-xs font-semibold text-[var(--cg-cyan)] hover:border-[var(--cg-cyan)]"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Fill Sample Solve</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleCommit()}
                  className="cg-btn-primary inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-bold"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>1. Seal Commit Hash</span>
                </button>
                <button
                  type="button"
                  disabled={demoStage === 'idle'}
                  onClick={handleReveal}
                  className="inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-4 py-2 text-xs font-semibold text-[var(--cg-text)] transition-colors hover:border-[var(--cg-good)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>2. Reveal After Window Closes</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-[var(--cg-line)] bg-[#0f141c] p-4 font-mono text-xs text-[#e7ecf2] dark:bg-[#0a0c0f] lg:col-span-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#222932] pb-2">
                  <span className="text-[#8b96a3]">Phase 1 · Commit Transaction</span>
                  <span className={demoStage === 'idle' ? 'text-[#8b96a3]' : 'text-[#6ee7a0]'}>
                    {demoStage === 'idle' ? 'Waiting' : 'Sealed on-chain'}
                  </span>
                </div>

                <div className="break-all text-[#c3ccd6]">
                  {commitHash ? (
                    <>
                      <span className="text-[#8b96a3]">commitHash = </span>
                      <span className="text-[#7cc7ff]">{commitHash}</span>
                    </>
                  ) : (
                    <span className="text-[#8b96a3]">
                      Click “1. Seal Commit Hash” to compute SHA-256(answer + salt). Mempool observers cannot reverse this hash.
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between border-b border-[#222932] pt-2 pb-2">
                  <span className="text-[#8b96a3]">Phase 2 · Reveal &amp; Verify</span>
                  <span
                    className={
                      demoStage === 'revealed'
                        ? isCorrect
                          ? 'text-[#6ee7a0]'
                          : 'text-[#ff7b7b]'
                        : 'text-[#8b96a3]'
                    }
                  >
                    {demoStage === 'revealed'
                      ? isCorrect
                        ? 'Valid · Reward Shared'
                        : 'Mismatch / Incorrect'
                      : 'Locked until commit closes'}
                  </span>
                </div>

                {demoStage === 'revealed' ? (
                  <div className="space-y-1.5 text-[#c3ccd6]">
                    <div>
                      <span className="text-[#8b96a3]">Revealed answer: </span>
                      <span className="text-[#e7ecf2]">{userAnswer}</span>
                      <span className="text-[#8b96a3]"> · salt: {saltHex}</span>
                    </div>
                    <div className="text-[#8b96a3]">{currentPuzzle.explanation}</div>
                  </div>
                ) : (
                  <p className="text-[#8b96a3]">
                    Once the commit window ends, your reveal proves your committed hash matched the solution—without letting copycats enter late.
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#222932] pt-3">
                <span className="text-[#8b96a3]">Ready for real testnet rounds?</span>
                <a
                  href={COGITA_PAGES.mine}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#e8175d] hover:underline"
                >
                  Open real miner ↗
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
