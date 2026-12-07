import { useState } from 'react';
import { Award, ExternalLink, GitBranch, Info } from 'lucide-react';
import { COGITA_DOCS, COGITA_PAGES } from '../data/cogitaData';

export function SeasonOneSection() {
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(2);
  const [streak, setStreak] = useState<number>(3);

  const basePoints = 10 * difficulty;
  const streakBonus = Math.min(25, Math.max(0, streak) * 5);
  const totalPerSolve = basePoints + streakBonus;
  const dailyPct = Math.min(100, Math.round((totalPerSolve / 1000) * 100));

  return (
    <section id="season-1" className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-24">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="cg-eyebrow">
            Season 1 · Points &amp; Referrals
          </p>
          <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
            Points for thinking. Referrals, three layers deep.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--cg-muted)]">
            Season 1 points measure participation on the testnet. Every point is
            recomputed deterministically from on-chain blocks using the rules
            below, and the points dashboard shows the exact line-by-line working.
          </p>
        </div>

        <a
          href={COGITA_PAGES.points}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[42px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl px-4 py-2 text-xs font-semibold text-[var(--cg-text)] transition-colors hover:border-[#e8175d]/60"
        >
          <span>Check My Points</span>
          <ExternalLink className="h-3.5 w-3.5 text-[#e8175d]" aria-hidden="true" />
        </a>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Scoring Rules + Interactive Simulator */}
        <div className="cg-surface rounded-xl p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--cg-line)] pb-4">
            <div>
              <h3 className="text-base font-bold text-[var(--cg-text)]">
                Mining Points Rules
              </h3>
              <p className="text-xs text-[var(--cg-muted)]">
                Verified on-chain per solved round
              </p>
            </div>
            <Award className="h-5 w-5 text-[var(--cg-warn)]" aria-hidden="true" />
          </div>

          <table className="mt-4 w-full border-collapse text-sm">
            <tbody className="divide-y divide-[var(--cg-line)]">
              <tr>
                <td className="py-3 text-[var(--cg-muted)]">Correct answer</td>
                <td className="py-3 text-right font-mono font-semibold text-[var(--cg-text)] tabular-nums">
                  10 × difficulty (10–30 pts)
                </td>
              </tr>
              <tr>
                <td className="py-3 text-[var(--cg-muted)]">Streak bonus</td>
                <td className="py-3 text-right font-mono font-semibold text-[var(--cg-good)] tabular-nums">
                  +5 per consecutive solve (max +25)
                </td>
              </tr>
              <tr>
                <td className="py-3 text-[var(--cg-muted)]">Daily mining cap</td>
                <td className="py-3 text-right font-mono font-semibold text-[var(--cg-text)] tabular-nums">
                  1,000 pts / UTC day
                </td>
              </tr>
              <tr>
                <td className="py-3 text-[var(--cg-muted)]">Wrong answer</td>
                <td className="py-3 text-right font-mono text-[var(--cg-bad)] tabular-nums">
                  0 pts · resets streak
                </td>
              </tr>
              <tr>
                <td className="py-3 text-[var(--cg-muted)]">Genesis Miner badge</td>
                <td className="py-3 text-right font-mono font-semibold text-[var(--cg-cyan)]">
                  First 100 solvers
                </td>
              </tr>
            </tbody>
          </table>

          {/* Interactive Round Points Estimator */}
          <div className="mt-6 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-[var(--cg-cyan)]">
                Round Points Estimator
              </span>
              <span className="font-mono text-sm font-bold text-[var(--cg-good)] tabular-nums">
                +{totalPerSolve} pts this solve
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 font-mono text-[11px] text-[var(--cg-muted)]">
                  Puzzle Difficulty
                </div>
                <div className="flex items-center gap-1 rounded-md bg-[var(--cg-panel)] p-1">
                  {([1, 2, 3] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`min-h-[34px] flex-1 rounded px-2 font-mono text-xs font-semibold transition-colors ${
                        difficulty === lvl
                          ? 'bg-[#e8175d] text-white'
                          : 'text-[var(--cg-muted)] hover:text-[var(--cg-text)]'
                      }`}
                    >
                      L{lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--cg-muted)]">
                  <span>Consecutive Streak</span>
                  <span className="text-[var(--cg-text)] tabular-nums">{streak}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  value={streak}
                  onChange={(e) => setStreak(Number(e.target.value))}
                  aria-label="Consecutive answer streak"
                  className="mt-2 h-2 w-full cursor-pointer accent-[#e8175d]"
                />
              </div>
            </div>

            <div className="mt-4">
              <div className="flex justify-between font-mono text-[11px] text-[var(--cg-muted)] tabular-nums">
                <span>
                  Base {basePoints} + Streak {streakBonus}
                </span>
                <span>{totalPerSolve} / 1,000 daily cap</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cg-line)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#e8175d] to-[#15803d] transition-[width] duration-200 dark:to-[#6ee7a0]"
                  style={{ width: `${Math.max(4, dailyPct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: 3-Layer Visual Referral Tree */}
        <div className="cg-surface flex flex-col justify-between rounded-xl p-6 lg:col-span-6">
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-[var(--cg-line)] pb-4">
              <div>
                <h3 className="text-base font-bold text-[var(--cg-text)]">
                  3-Layer Referral Pool
                </h3>
                <p className="text-xs text-[var(--cg-muted)]">
                  Funded from a separate pool—invited miners keep 100% of their points
                </p>
              </div>
              <GitBranch className="h-5 w-5 text-[#e8175d]" aria-hidden="true" />
            </div>

            <div className="mt-5 space-y-3">
              <div className="flex items-center gap-4 rounded-lg border border-[#e8175d]/40 bg-[var(--cg-panel-2)] p-4">
                <div className="w-16 shrink-0 font-mono text-2xl font-extrabold text-[#e8175d] tabular-nums">
                  10%
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--cg-text)]">
                    Layer 1 · Direct Referrals
                  </div>
                  <p className="text-xs text-[var(--cg-muted)]">
                    Bonus equal to 10% of the mining points earned by friends who start via your invite link.
                  </p>
                </div>
              </div>

              <div className="ml-4 flex items-center gap-4 rounded-lg border border-[var(--cg-violet)]/35 bg-[var(--cg-panel-2)] p-4 sm:ml-6">
                <div className="w-16 shrink-0 font-mono text-2xl font-extrabold text-[var(--cg-violet)] tabular-nums">
                  5%
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--cg-text)]">
                    Layer 2 · Second-Degree Network
                  </div>
                  <p className="text-xs text-[var(--cg-muted)]">
                    Bonus equal to 5% of the mining points earned by miners invited by your direct referrals.
                  </p>
                </div>
              </div>

              <div className="ml-8 flex items-center gap-4 rounded-lg border border-[var(--cg-cyan)]/35 bg-[var(--cg-panel-2)] p-4 sm:ml-12">
                <div className="w-16 shrink-0 font-mono text-2xl font-extrabold text-[var(--cg-cyan)] tabular-nums">
                  2%
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--cg-text)]">
                    Layer 3 · Third-Degree Network
                  </div>
                  <p className="text-xs text-[var(--cg-muted)]">
                    Bonus equal to 2% of the mining points earned by the third layer in your invite graph.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            <div className="rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-3.5 text-xs leading-relaxed text-[var(--cg-muted)]">
              <strong className="text-[var(--cg-text)]">Activation &amp; Daily Limit:</strong>{' '}
              A referral begins counting once the invited miner records 10 correct
              answers across 3 different UTC days. You accrue referral rewards
              while you have mined within the past 7 days, up to 500 referral
              points per day.
            </div>

            <div className="flex items-start gap-2.5 rounded-lg border border-[var(--cg-warn)]/35 bg-[var(--cg-panel-2)] p-3.5 text-xs leading-relaxed text-[var(--cg-warn)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Testnet COGITA has <strong>no monetary value</strong>, and Season 1
                points are <strong>not a promise or guarantee</strong> of any future
                token, airdrop, or financial asset.{' '}
                <a
                  href={COGITA_DOCS.howToPoints}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:opacity-80"
                >
                  Read points rules ↗
                </a>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
