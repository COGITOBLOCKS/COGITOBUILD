import { useState } from 'react';
import { COGITA_PAGES } from '../data/cogitaData';
import { sha256Hex } from '../lib/format';
import { ActArrow } from './Icon';

const SAMPLES = [
  { prompt: 'Which prime number comes next after 31?', answer: '37', why: '32 to 36 are all composite; 37 is the next prime.' },
  { prompt: 'How many times does the letter “t” appear in “post-quantum thought”?', answer: '4', why: 'pos(t)-quan(t)um (t)hough(t): four.' },
  { prompt: 'What is the next number in the sequence 2, 6, 12, 20, 30, …?', answer: '42', why: 'The gaps grow by two: +4, +6, +8, +10, then +12.' },
];

const SALT = '9f3c2a1e';

/** A 256-bit hash drawn as a 16 × 16 lattice of points: lit where the bit is 1. */
function Seal({ hash, state }: { hash: string; state: 'idle' | 'sealed' | 'revealed-ok' | 'revealed-bad' }) {
  const bits: number[] = [];
  const hex = hash || '0'.repeat(64);
  for (const c of hex) {
    const v = parseInt(c, 16);
    for (let b = 3; b >= 0; b--) bits.push((v >> b) & 1);
  }
  const lit = state === 'revealed-bad' ? 'var(--bad)' : state === 'idle' ? 'var(--line-2)' : 'var(--fg)';
  return (
    <svg viewBox="0 0 160 160" className="h-auto w-full max-w-[260px]" role="img" aria-label={state === 'idle' ? 'An empty seal: nothing committed yet' : `The seal: SHA-256 of your answer and salt, ${hash.slice(0, 12)}…`}>
      {bits.map((bit, i) => {
        const x = (i % 16) * 10 + 5;
        const y = Math.floor(i / 16) * 10 + 5;
        const on = bit === 1 && state !== 'idle';
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={on ? 2.6 : 1}
            fill={on ? (i % 37 === 0 && state !== 'revealed-bad' ? 'var(--accent)' : lit) : 'var(--line-2)'}
            style={{ transition: `r 420ms cubic-bezier(.16,1,.3,1) ${(i % 16) * 12 + Math.floor(i / 16) * 6}ms, fill 300ms` }}
          />
        );
      })}
    </svg>
  );
}

export function CommitLab() {
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState(SAMPLES[0].answer);
  const [hash, setHash] = useState('');
  const [stage, setStage] = useState<'idle' | 'committed' | 'revealed'>('idle');
  const sample = SAMPLES[idx];
  const correct = answer.trim().toLowerCase() === sample.answer.toLowerCase();

  const pick = (i: number) => {
    setIdx(i);
    setAnswer(SAMPLES[i].answer);
    setHash('');
    setStage('idle');
  };

  const commit = async () => {
    const h = await sha256Hex(`${answer.trim() || sample.answer}:${SALT}:demo-round`);
    setHash(h);
    setStage('committed');
    window.dispatchEvent(new Event('cg:pulse'));
  };

  const sealState = stage === 'idle' ? 'idle' : stage === 'committed' ? 'sealed' : correct ? 'revealed-ok' : 'revealed-bad';

  return (
    <section id="lab" data-scene="lab" className="chapter" aria-labelledby="lab-title">
      <div className="wrap">
        <div className="grid12 gap-y-10">
          <div className="col-span-4 lg:col-span-4">
            <p className="t-label">Try it · runs only in your browser, not live mining</p>
            <h2 id="lab-title" className="t-h2 mt-5 !text-[clamp(2rem,1.4rem+2.4vw,3.75rem)]">
              Seal a <span className="brukt">thought</span> yourself.
            </h2>
            <p className="t-body mt-6 max-w-[40ch]">
              Commit an answer and watch it become a seal: the SHA-256 of your answer and a salt, drawn as 256 points. Anyone can
              see the seal. Nobody can read the answer inside it until you reveal.
            </p>
            <div className="tabs mt-8" role="tablist" aria-label="Sample puzzles">
              {SAMPLES.map((_, i) => (
                <button key={i} type="button" role="tab" aria-selected={idx === i} onClick={() => pick(i)}>
                  Sample {i + 1}
                </button>
              ))}
            </div>
          </div>

          <div className="plate plate-full col-span-4 grid gap-8 md:grid-cols-[1fr_auto] lg:col-span-8 lg:col-start-5 lg:p-8">
            <div className="flex min-w-0 flex-col">
              <p className="t-label">Puzzle</p>
              <p className="mt-3 text-[var(--step-lead)] leading-snug">{sample.prompt}</p>

              <label htmlFor="lab-answer" className="t-label mt-8 block">
                Your AI’s answer (edit it)
              </label>
              <input
                id="lab-answer"
                className="field mt-2"
                value={answer}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  if (stage !== 'idle') {
                    setStage('idle');
                    setHash('');
                  }
                }}
              />
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" className="ctl" onClick={() => void commit()}>
                  1 · Seal the commit
                </button>
                <button type="button" className="ctl" disabled={stage === 'idle'} onClick={() => setStage('revealed')}>
                  2 · Reveal after the window
                </button>
              </div>

              <div className="term mt-6" aria-live="polite">
                <div className="term-bar">
                  <span>{stage === 'idle' ? 'Waiting for a commit' : stage === 'committed' ? 'Committed · sealed' : correct ? 'Revealed · valid, reward shared' : 'Revealed · does not match the solution'}</span>
                </div>
                <pre className="!whitespace-pre-wrap break-all">
                  {stage === 'idle'
                    ? 'commit = sha256(answer : salt : round)'
                    : `commit = ${hash}${stage === 'revealed' ? `\nreveal = "${answer}" : ${SALT}\n${sample.why}` : ''}`}
                </pre>
              </div>
            </div>
            <div className="flex flex-col items-center justify-center gap-3">
              <Seal hash={hash} state={sealState} />
              <span className="text-[var(--step-micro)] uppercase tracking-[.04em] text-[var(--fg-3)]">256 bits · 1 point each</span>
            </div>
          </div>
        </div>
        <div className="mt-10 flex justify-end">
          <a href={COGITA_PAGES.mine} className="act">
            Answer a real round
            <ActArrow />
          </a>
        </div>
      </div>
    </section>
  );
}
