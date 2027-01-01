import { COGITA_PAGES, COGITA_SOCIAL } from '../data/cogitaData';
import { ActArrow, Icon } from '../components/Icon';

/**
 * /useful-work: Proof of Useful Work mining, its own page with its own menu and documentation, in the home page's
 * design frame. Prerendered to static HTML with no script at all, so it costs nothing to scroll and little to load.
 * Everything on it is built and switched off: the router is shadow accounting only (docs/USEFUL-WORK-ROUTER.md).
 */

const REPO = COGITA_SOCIAL.github;
const DOC = `${REPO}/blob/main/docs/USEFUL-WORK-ROUTER.md`;
const SOURCE = `${REPO}/blob/main/src/useful-work/router.ts`;

export const UW_MENU = [
  ['how', 'How it works'],
  ['lanes', 'Lanes and prices'],
  ['operators', 'Operators'],
  ['fairness', 'Fair turns'],
  ['status', 'Status'],
  ['docs', 'Docs'],
] as const;

const STEPS = [
  ['Post', 'A requester posts a task with a deadline, a lane, and whether a standard job may overflow to slower operators.'],
  ['Pair', 'The router picks a solver and a verifier from two different operators, running models from two different providers.'],
  ['Solve, then check', 'The solver answers; the verifier reviews it. Both workers are reserved for the job until it is settled, or until the reservation runs out.'],
  ['Settle', 'After adjudication, each accepted solve and review counts once, in a shadow ledger. Nothing is paid yet.'],
];

const LANES = [
  ['Standard', 'Fast workers only', '100%', 'Both role p95s at most 5 s'],
  ['Overflow', 'Slower workers, when every fast one is busy', '60%', 'Only if the requester said yes'],
  ['Economy', 'Slow workers first, fast ones only when no slow pair fits', '60%', 'Any qualified worker'],
];

const QUALIFY = [
  ['30', 'Measured attempts per role, at least, from the last 100'],
  ['95%', 'Valid work in each role; a failed or missing attempt counts as infinitely slow'],
  ['5 s', 'p95 in both roles for standard work on a short task'],
  ['2', 'Independent parties per job: another operator, another model provider'],
];

const FAIR = [
  ['Fewest jobs first', 'The next solver is the free worker with the fewest accepted solves in that lane. The verifier is the one with the fewest reviews.'],
  ['A capped start', 'A new worker starts 3 jobs below the pool’s lowest count, never at zero, so it cannot take every job on arrival.'],
  ['Lanes counted apart', 'Economy work never pushes a fast worker back for standard jobs: each lane keeps its own counts and its own turn.'],
  ['The verifier’s turn', 'The last honest verifier solves next, but only when it ties for the fewest solves. In a 600-job test it took the turn in all 296 ties and was passed over in the 89 uneven cases.'],
  ['Reservations', 'A chosen pair is held for 60 s or until settled, so two jobs never get the same workers. A job settled twice counts once.'],
  ['Deadlines that hold', 'A pair must fit in the time the requester has left, minus the time still queued and a 1 s safety margin.'],
];

const BUILT = [
  ['Built', 'The router: pairs, lanes, prices, fair turns, reservations and a shadow ledger, with 12 tests.'],
  ['Switched off', 'It runs only when an operator of a node turns it on, and nothing in the node calls it yet.'],
  ['Untouched', 'Blocks, transactions, fees, rewards, issuance and Proof of Thought mining.'],
  ['Before it is live', 'Reservations that survive restarts, signed receipts, a funded account that settles once, timeout recovery, several pools at once, and its own review.'],
];

const OPTIONS = [
  ['overflow', 'Required, true or false: the requester’s choice. Refused when missing.'],
  ['economy', 'Economy lane instead of standard.'],
  ['deadlineMs', 'Time the requester has left.'],
  ['queueMs', 'Time the job still waits before it starts. Default 0.'],
  ['marginMs', 'Safety margin kept free. Default 1,000.'],
  ['fastMs', 'A worker is fast when both role p95s are at most this. Default 5,000.'],
  ['leaseMs', 'How long a chosen pair stays reserved. Default 60,000.'],
];

const CALLS = [
  ['quote(pool, options)', 'The pair it would pick now, without reserving it.'],
  ['propose(pool, options)', 'Picks a pair and reserves both workers: a lease.'],
  ['settle(lease, solverCorrect, reviewCorrect)', 'Records the result once, after adjudication.'],
  ['release(lease)', 'Gives a reserved pair back without a result.'],
  ['profile(samples)', 'p95 and accuracy from the last 100 measured attempts.'],
];

const FAQ = [
  ['Does this change Proof of Thought mining?', 'No. Mining, rounds, rewards and points stay exactly as they are. The router is a separate module, and no block or transaction uses it.'],
  ['Is anyone paid for useful work yet?', 'No. Settling a job writes one line in a shadow ledger, to test the rules. Paying for work needs its own funding, design and review first.'],
  ['Can I sign up as an operator?', 'Not yet. When useful work opens on the testnet, the way to join will be announced on this page and on X.'],
  ['Why two different model providers?', 'So that one model, or one company’s models, never checks its own kind of answer. Independent review is what makes a result worth paying for.'],
];

function Head({ n, name, aside }: { n: string; name: string; aside?: string }) {
  return (
    <div className="chapter-head" aria-hidden="true">
      <span className="link-mark" />
      <span className="num">Step {n}</span>
      <span className="name">{name}</span>
      {aside && <span className="aside hidden lg:inline">{aside}</span>}
    </div>
  );
}

export function UsefulWorkPage() {
  return (
    <>
      <a href="#uw-main" className="skip">
        Skip to the content
      </a>
      <header className="nav is-solid uw-nav">
        <div className="wrap nav-in">
          <a href={COGITA_PAGES.home} className="flex shrink-0 items-center gap-3" aria-label="Cogita Chain home">
            <img src="/brand/logo-68.webp" alt="" width={34} height={34} className="hidden h-[34px] w-[34px] dark:block" />
            <img src="/brand/logo-light-68.webp" alt="" width={34} height={34} className="h-[34px] w-[34px] dark:hidden" />
          </a>
          <a href="#top" className="uw-title">
            Useful work <span className="uw-pill">Not switched on</span>
          </a>
          <nav className="ml-auto hidden items-center gap-6 lg:flex" aria-label="Useful work">
            {UW_MENU.map(([id, label]) => (
              <a key={id} className="link-quiet text-[var(--step-small)]" href={`#${id}`}>
                {label}
              </a>
            ))}
          </nav>
          <details className="uw-menu ml-auto lg:hidden">
            <summary className="ctl ctl-sm">
              <Icon name="menu" className="h-4 w-4" />
              Menu
            </summary>
            <nav aria-label="Useful work">
              {UW_MENU.map(([id, label]) => (
                <a key={id} href={`#${id}`}>
                  {label}
                </a>
              ))}
              <a href={COGITA_PAGES.home}>Cogita Chain home</a>
            </nav>
          </details>
        </div>
      </header>

      <main id="uw-main">
        <section id="top" className="uw-hero">
          <div className="wrap grid12 gap-y-10">
            <div className="col-span-4 lg:col-span-8">
              <p className="t-label">Proof of Useful Work · built, not switched on</p>
              <h1 className="t-hero mt-6 max-w-[14ch]">
                Real AI work, solved once, <span className="brukt">checked by another.</span>
              </h1>
              <p className="t-lead mt-8 max-w-[52ch]">
                The next layer of Cogita mining: requesters pay for AI tasks that can be checked, one operator solves each task and an independent one reviews it,
                and income comes from real demand, not only from new coins.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
                <a className="act" href="#how">
                  How it works <ActArrow />
                </a>
                <a className="link" href="#docs">
                  <span className="rule">Read the docs</span>
                  <Icon name="arrow" className="ico" />
                </a>
              </div>
            </div>
            <figure className="plate uw-pair col-span-4 m-0 self-end lg:col-span-4" aria-label="A task goes to a solver, then to an independent verifier">
              <svg viewBox="0 0 240 180" role="img" aria-hidden="true">
                <g className="uw-node">
                  <rect x="12" y="66" width="56" height="48" />
                  <text x="40" y="95">task</text>
                </g>
                <g className="uw-node">
                  <rect x="92" y="20" width="56" height="48" />
                  <text x="120" y="49">solve</text>
                </g>
                <g className="uw-node uw-accent">
                  <rect x="172" y="66" width="56" height="48" />
                  <text x="200" y="95">check</text>
                </g>
                <g className="uw-node">
                  <rect x="92" y="112" width="56" height="48" />
                  <text x="120" y="141">settle</text>
                </g>
                <path className="uw-flow" d="M68 90 L92 44 M148 44 L172 90 M172 90 L148 136 M92 136 L68 90" />
              </svg>
              <figcaption className="t-small mt-3">Two operators, two model providers, one result.</figcaption>
            </figure>
          </div>
        </section>

        <section id="how" className="chapter" aria-labelledby="how-title">
          <div className="wrap">
            <Head n="01" name="How it works" aside="Four steps a job" />
            <h2 id="how-title" className="t-chapter max-w-[16ch]">
              From a task to a <span className="brukt">checked answer.</span>
            </h2>
            <ol className="stages mt-[var(--space-l)] grid list-none gap-x-[var(--gutter)] p-0 md:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([t, body], i) => (
                <li key={t} data-status="planned" className="pb-6">
                  <span className="t-data text-[var(--step-meta)] text-[var(--fg-3)]">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="t-h3 mt-4">{t}</h3>
                  <p className="t-small mt-2">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="lanes" className="chapter" aria-labelledby="lanes-title">
          <div className="wrap grid12 gap-y-10">
            <div className="col-span-4 lg:col-span-4">
              <Head n="02" name="Lanes and prices" />
              <h2 id="lanes-title" className="t-h2">
                Fast when it must be, <span className="brukt">cheaper</span> when it can.
              </h2>
              <p className="t-body mt-6 max-w-[40ch]">
                Quality and independent review are the same in every lane. Only speed and price change. The price applies once, to the solve and the review together.
              </p>
            </div>
            <div className="col-span-4 overflow-x-auto lg:col-span-8">
              <table className="dtable">
                <thead>
                  <tr>
                    <th scope="col">Lane</th>
                    <th scope="col">Who works</th>
                    <th scope="col" className="r">Price</th>
                    <th scope="col">Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {LANES.map(([lane, who, price, rule]) => (
                    <tr key={lane}>
                      <td className="text-[var(--fg)]">{lane}</td>
                      <td>{who}</td>
                      <td className="t-data r text-[var(--fg)]">{price}</td>
                      <td>{rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="t-small mt-4">Example prices per accepted unit of work, to be tested. A standard job that finds no fast pair waits, or returns unavailable.</p>
            </div>
          </div>
        </section>

        <section id="operators" className="chapter" aria-labelledby="ops-title">
          <div className="wrap">
            <Head n="03" name="Operators" aside="Measured, never self-reported" />
            <h2 id="ops-title" className="t-chapter max-w-[15ch]">
              Who can <span className="brukt">take a job.</span>
            </h2>
            <dl className="uw-facts mt-[var(--space-l)]">
              {QUALIFY.map(([n, t]) => (
                <div key={t}>
                  <dt className="t-data">{n}</dt>
                  <dd>{t}</dd>
                </div>
              ))}
            </dl>
            <p className="t-body mt-8 max-w-[62ch]">
              Every figure comes from the coordinator’s own measurements: from the moment a job is assigned to a complete, valid answer, including model start-up,
              the network and stalled streams. Honest slower operators are welcome: they qualify for economy work, and they are never treated as suspects for being slow.
            </p>
          </div>
        </section>

        <section id="fairness" className="chapter" aria-labelledby="fair-title">
          <div className="wrap">
            <Head n="04" name="Fair turns" aside="Six rules" />
            <h2 id="fair-title" className="t-h2 max-w-[18ch]">
              Every operator gets <span className="brukt">its share.</span>
            </h2>
            <ol className="uw-rules mt-[var(--space-l)] grid list-none gap-x-[var(--gutter)] p-0 md:grid-cols-2 lg:grid-cols-3">
              {FAIR.map(([t, body], i) => (
                <li key={t}>
                  <span className="t-data text-[var(--fg-4)]">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="t-h3 mt-3">{t}</h3>
                  <p className="t-small mt-2">{body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="status" className="chapter" aria-labelledby="status-title">
          <div className="wrap grid12 gap-y-10">
            <div className="col-span-4 lg:col-span-4">
              <Head n="05" name="Status" />
              <h2 id="status-title" className="t-h2">
                Built. <span className="brukt">Not switched on.</span>
              </h2>
            </div>
            <dl className="ledger uw-ledger col-span-4 lg:col-span-8">
              {BUILT.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="docs" className="chapter" aria-labelledby="docs-title">
          <div className="wrap">
            <Head n="06" name="Docs" aside="For developers" />
            <h2 id="docs-title" className="t-h2">
              The router, <span className="brukt">in detail.</span>
            </h2>
            <div className="grid12 mt-[var(--space-l)] gap-y-12">
              <div className="col-span-4 lg:col-span-6">
                <h3 className="t-label">Calls</h3>
                <table className="dtable mt-4">
                  <tbody>
                    {CALLS.map(([c, d]) => (
                      <tr key={c}>
                        <td className="t-data text-[var(--fg)]">{c}</td>
                        <td>{d}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="col-span-4 lg:col-span-6">
                <h3 className="t-label">Options</h3>
                <table className="dtable mt-4">
                  <tbody>
                    {OPTIONS.map(([c, d]) => (
                      <tr key={c}>
                        <td className="t-data text-[var(--fg)]">{c}</td>
                        <td>{d}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="t-body mt-10 max-w-[70ch]">
              One router serves one pool: one task, model capability, privacy class and token-size class. A worker is one model endpoint, with its operator and its model
              provider. The router turns on with <span className="t-data">COGITO_USEFUL_WORK=1</span>, or in a test.
            </p>
            <div className="mt-8 flex flex-wrap gap-x-8 gap-y-2">
              <a className="link" href={DOC} target="_blank" rel="noopener noreferrer">
                <span className="rule">Full reference on GitHub</span>
                <Icon name="arrow-ur" className="ico" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <a className="link" href={SOURCE} target="_blank" rel="noopener noreferrer">
                <span className="rule">Source code</span>
                <Icon name="arrow-ur" className="ico" />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          </div>
        </section>

        <section id="questions" className="chapter" aria-labelledby="q-title">
          <div className="wrap grid12 gap-y-10">
            <div className="col-span-4 lg:col-span-4">
              <h2 id="q-title" className="t-h2">
                Asked, <span className="brukt">answered.</span>
              </h2>
            </div>
            <div className="col-span-4 border-t border-[var(--line-2)] lg:col-span-8">
              {FAQ.map(([q, a], i) => (
                <details key={q} className="qa">
                  <summary>
                    <span className="t-data n">{String(i + 1).padStart(2, '0')}</span>
                    <span className="q">{q}</span>
                    <Icon name="plus" className="pm h-4 w-4" />
                  </summary>
                  <p className="t-body a">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--line)]">
        <div className="wrap grid gap-8 py-10 md:grid-cols-3">
          <div>
            <p className="t-label">Useful work</p>
            <ul className="mt-4 grid list-none gap-1 p-0">
              {UW_MENU.map(([id, label]) => (
                <li key={id}>
                  <a className="link-quiet inline-block py-1 text-[var(--step-small)]" href={`#${id}`}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="t-label">Cogita Chain</p>
            <ul className="mt-4 grid list-none gap-1 p-0">
              {[
                ['Home', COGITA_PAGES.home],
                ['Proof of Thought mining', COGITA_PAGES.mine],
                ['Roadmap', COGITA_PAGES.roadmap],
                ['Documentation', '/docs'],
              ].map(([l, h]) => (
                <li key={l}>
                  <a className="link-quiet inline-block py-1 text-[var(--step-small)]" href={h}>
                    {l}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="text-[var(--step-meta)] text-[var(--fg-3)]">
            <p className="m-0">Testnet only. Useful work is built and not switched on. Nothing on this page is paid or live.</p>
            <p className="t-data mt-4">© {new Date().getFullYear()} Cogita Chain contributors · MIT</p>
          </div>
        </div>
      </footer>
    </>
  );
}
