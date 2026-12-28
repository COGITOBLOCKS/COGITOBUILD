import { useState } from 'react';
import { COGITA_DOCS, COGITA_PAGES } from '../data/cogitaData';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';

const RULES: Array<[string, string]> = [
  ['Correct answer', '10 × difficulty · 10–30 points'],
  ['Streak bonus', '+5 per consecutive solve, up to +25'],
  ['Daily mining cap', '1,000 points per UTC day'],
  ['Wrong answer', '0 points, and the streak resets'],
  ['Genesis Miner badge', 'The first 100 solvers'],
];

const DEPTH: Array<[string, string, string]> = [
  ['10%', 'Layer 1', 'of the mining points earned by friends who start from your invite link'],
  ['5%', 'Layer 2', 'of the mining points earned by the miners they invite'],
  ['2%', 'Layer 3', 'of the mining points earned one layer further out'],
];

export function SeasonSection() {
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(2);
  const [streak, setStreak] = useState(3);
  const base = 10 * difficulty;
  const bonus = Math.min(25, streak * 5);
  const total = base + bonus;
  const solvesToCap = Math.ceil(1000 / total);

  return (
    <section id="season-1" data-scene="season" className="chapter" aria-labelledby="season-title">
      <div className="wrap">
        <ChapterHead n="07" name="Season 1" aside="Points and referrals" />

        <div className="grid12 gap-y-8">
          <div className="col-span-4 lg:col-span-8">
            <Kinetic as="h2" id="season-title" className="t-chapter" text="Points for *thinking.*" />
          </div>
          <div className="col-span-4 lg:col-span-4 lg:self-end">
            <p className="t-body max-w-[40ch]">
              Season 1 points measure participation on the testnet. Every point is recomputed from on-chain blocks with the
              rules below, and the points page shows the working line by line.
            </p>
            <a className="link mt-4" href={COGITA_PAGES.points}>
              <span className="rule">Check your points</span>
              <Icon name="arrow" className="ico" />
            </a>
          </div>
        </div>

        <div className="mt-[var(--space-l)] grid12 gap-y-14">
          {/* Rules + estimator */}
          <div className="col-span-4 lg:col-span-6">
            <h3 className="t-label">Mining points, per solved round</h3>
            <dl className="mt-4 border-t border-[var(--line-2)]">
              {RULES.map(([k, v]) => (
                <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-[var(--line)] py-3.5">
                  <dt className="text-[var(--fg-2)]">{k}</dt>
                  <dd className="t-data m-0 text-[var(--step-small)]">{v}</dd>
                </div>
              ))}
            </dl>

            <div className="plate plate-full mt-10" role="group" aria-labelledby="est-title">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h4 id="est-title" className="t-label">
                  Estimator
                </h4>
                <output className="t-data text-[var(--step-h3)]" aria-live="polite">
                  +{total} <span className="text-[var(--step-small)] text-[var(--fg-3)]">points this solve</span>
                </output>
              </div>
              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                <fieldset className="m-0 border-0 p-0">
                  <legend className="mb-2 text-[var(--step-meta)] text-[var(--fg-3)]">Puzzle difficulty</legend>
                  <div className="tabs">
                    {([1, 2, 3] as const).map((l) => (
                      <button key={l} type="button" aria-pressed={difficulty === l} onClick={() => setDifficulty(l)}>
                        Level {l}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <label htmlFor="streak" className="mb-2 flex justify-between text-[var(--step-meta)] text-[var(--fg-3)]">
                    <span>Consecutive correct answers</span>
                    <span className="t-data text-[var(--fg)]">{streak}</span>
                  </label>
                  <input id="streak" type="range" min={0} max={6} value={streak} onChange={(e) => setStreak(Number(e.target.value))} className="range w-full" />
                </div>
              </div>
              <div className="mt-6">
                <div className="t-data flex justify-between text-[var(--step-micro)] text-[var(--fg-3)]">
                  <span>
                    base {base} + streak {bonus}
                  </span>
                  <span>{solvesToCap} solves reach the 1,000 daily cap</span>
                </div>
                <div className="mt-2 flex h-2 gap-[2px]" aria-hidden>
                  {Array.from({ length: 50 }, (_, i) => (
                    <i key={i} className={`flex-1 ${i < Math.round((total / 1000) * 50) || i === 0 ? 'bg-[var(--accent)]' : 'bg-[var(--line-2)]'}`} />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Referral depth */}
          <div className="col-span-4 lg:col-span-5 lg:col-start-8">
            <h3 className="t-label">Referrals, three layers deep</h3>
            <p className="t-small mt-2">Paid from a separate pool: invited miners keep all of their own points.</p>
            <ol className="mt-6 list-none p-0">
              {DEPTH.map(([pct, layer, body], i) => (
                <li key={layer} className="grid grid-cols-[auto_1fr] items-baseline gap-x-5 border-t border-[var(--line-2)] py-5" style={{ paddingLeft: `${i * 1.5}rem` }}>
                  <span className="text-[clamp(2.5rem,1.8rem+2.4vw,4.25rem)] font-medium leading-none tracking-[-0.04em]">{pct}</span>
                  <span>
                    <span className="t-label block">{layer}</span>
                    <span className="t-small mt-1 block text-[var(--fg-2)]">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
            <p className="t-small mt-2 border-t border-[var(--line)] pt-5">
              A referral starts counting once the invited miner has 10 correct answers across 3 different UTC days. You earn
              referral points while you have mined within the past 7 days, up to 500 a day.
            </p>
            <p className="mt-6 border-l-2 border-[var(--warn)] pl-4 text-[var(--step-small)] text-[var(--fg-2)]">
              Testnet COGITA has no monetary value. Season 1 points earned through testnet activity count toward the
              mainnet COGITA airdrop.{' '}
              <a className="underline decoration-[var(--line-2)] underline-offset-4 hover:decoration-[var(--fg)]" href={COGITA_DOCS.howToPoints} target="_blank" rel="noopener noreferrer">
                Read the points rules
              </a>{' '}
              and{' '}
              <a className="underline decoration-[var(--line-2)] underline-offset-4 hover:decoration-[var(--fg)]" href={COGITA_DOCS.airdropRules} target="_blank" rel="noopener noreferrer">
                one person, one account
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
