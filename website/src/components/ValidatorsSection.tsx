import { COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import { fmt } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { NodeUpgradeNote } from './Upgrades';
import { Icon } from './Icon';

interface Entry {
  title: string;
  body: string;
  facts: string[];
  href: string;
  cta: string;
}

const STAKE: Entry[] = [
  {
    title: 'Stake',
    body: 'Lock coins you earned by mining and collect Season 1 points every day you keep them staked.',
    facts: ['1 point per 100 COGITA a day', '+10% per full week, up to +50%', 'Up to 300 points a day', 'Unstaking takes 7 days'],
    href: `${COGITA_PAGES.mine}#stake`,
    cta: 'Stake in your wallet',
  },
  {
    title: 'Delegate',
    body: 'Back a testnet validator with your stake. You earn on every day its node keeps at least 80% uptime.',
    facts: ['Pick from the live validator list', 'Undelegate any time (7 days)'],
    href: `${COGITA_PAGES.mine}#delegate`,
    cta: 'Delegate',
  },
  {
    title: 'Validate',
    body: 'Bond 50,000 testnet COGITA and run the one-click node for Windows, Mac or Linux.',
    facts: ['100 points a day at 80% uptime', '+10% of your delegators’ staking points'],
    href: COGITA_PAGES.validators,
    cta: 'Validator setup',
  },
];

const MORE: Entry[] = [
  {
    title: 'A wallet you can talk to',
    body: 'Ask your own AI to send, stake, make a payment QR code, buy a name or mine for you. It prepares each step and you tap Confirm.',
    facts: ['Web, Windows, Mac and Chrome extension', 'Keys stay encrypted on your device', 'OpenAI, Gemini, Anthropic, Ollama and more'],
    href: COGITA_PAGES.wallet,
    cta: 'Open the wallet',
  },
  {
    title: 'Payment links and QR codes',
    body: 'Make a link or QR code anyone can scan to send you testnet COGITA, with an optional amount and note.',
    facts: ['Works with any address or name.cog'],
    href: COGITA_PAGES.pay,
    cta: 'Make a payment link',
  },
  {
    title: 'Teams',
    body: 'Join a team with friends or your community and climb the team leaderboard together.',
    facts: ['Join or leave from your wallet'],
    href: COGITA_PAGES.teams,
    cta: 'See the teams',
  },
  {
    title: 'Public profiles',
    body: 'Every miner gets a public page with points, streak, quests, staking and team.',
    facts: ['Find anyone by name.cog'],
    href: COGITA_PAGES.profile,
    cta: 'Look up a profile',
  },
  {
    title: 'Quests',
    body: 'One-time bonus points for trying each part of the network.',
    facts: ['Send +20 · Stake +50 · Delegate +30', 'Name +50 · Team +20 · 7 days +100', 'Invite +100 · Validator +200'],
    href: `${COGITA_PAGES.mine}#stake`,
    cta: 'Track your quests',
  },
];

function Row({ e, n }: { e: Entry; n: string }) {
  return (
    <li className="grid grid-cols-[2.5rem_1fr] gap-x-4 border-b border-[var(--line)] py-6 lg:grid-cols-[2.5rem_minmax(0,5fr)_minmax(0,4fr)]">
      <span className="t-data pt-1 text-[var(--fg-3)]">{n}</span>
      <div>
        <h4 className="t-h3">{e.title}</h4>
        <p className="t-small mt-3 max-w-[46ch] text-[var(--fg-2)]">{e.body}</p>
        <a className="link mt-2" href={e.href}>
          <span className="rule">{e.cta}</span>
          <Icon name="arrow" className="ico" />
        </a>
      </div>
      <ul className="t-small col-start-2 mt-4 grid list-none content-start gap-1.5 p-0 text-[var(--fg-3)] lg:col-start-auto lg:mt-1.5">
        {e.facts.map((f) => (
          <li key={f} className="border-l border-[var(--line-2)] pl-3">
            {f}
          </li>
        ))}
      </ul>
    </li>
  );
}

/* The five wallet extras are secondary to staking, so they sit as a quiet
   two-column index instead of five more full-width rows. */
function Tile({ e, n }: { e: Entry; n: string }) {
  return (
    <li className="flex flex-col border-b border-[var(--line)] py-5 sm:odd:pr-6 sm:even:border-l sm:even:pl-6 sm:last:odd:col-span-2">
      <p className="m-0 flex items-baseline gap-3">
        <span className="t-data text-[var(--fg-4)]">{n}</span>
        <span className="font-medium text-[var(--fg)]">{e.title}</span>
      </p>
      <p className="t-small mt-2 text-[var(--fg-2)]">{e.body}</p>
      <p className="t-small mt-2 text-[var(--fg-4)]">{e.facts.join(' · ')}</p>
      <a className="link mt-auto pt-3" href={e.href}>
        <span className="rule">{e.cta}</span>
        <Icon name="arrow" className="ico" />
      </a>
    </li>
  );
}

export function ValidatorsSection({ network }: { network: NetworkState }) {
  const v = network.status?.validators;
  const staked = network.status?.stakedCogi;
  return (
    <section id="validators" data-scene="validators" className="chapter" aria-labelledby="val-title">
      <div className="wrap">
        <ChapterHead n="05" name="Validators and staking" aside="Live on the testnet today" />

        <div className="grid12 gap-y-10">
          <div className="col-span-4 lg:col-span-5">
            <div className="lg:sticky lg:top-[calc(var(--nav-h)+48px)]">
              <Kinetic as="h2" id="val-title" className="t-h2" text="Keep the chain *honest.*" />
              <p className="t-body mt-6 max-w-[42ch]">
                Mining earns COGITA. Staking, delegating and running a validator put those coins to work keeping blocks
                coming, and each earns Season 1 points.
              </p>
              <NodeUpgradeNote network={network} className="mt-6" />
              <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-[var(--line-2)] pt-6">
                <div>
                  <dt className="t-label">Active validators</dt>
                  <dd className="t-data m-0 mt-2 text-[var(--step-h3)]">{v ? fmt(v.active) : '—'}</dd>
                </div>
                <div>
                  <dt className="t-label">Bond each</dt>
                  <dd className="t-data m-0 mt-2 text-[var(--step-h3)]">{v ? fmt(v.bondCogi) : '50,000'}</dd>
                </div>
                <div>
                  <dt className="t-label">Staked now</dt>
                  <dd className="t-data m-0 mt-2 text-[var(--step-h3)]">{staked !== undefined ? fmt(staked) : '—'}</dd>
                </div>
                <div>
                  <dt className="t-label">Unbonding</dt>
                  <dd className="t-data m-0 mt-2 text-[var(--step-h3)]">7 days</dd>
                </div>
              </dl>
              <p className="t-small mt-4 text-[var(--fg-4)]">Counts read from the testnet node; COGITA amounts in whole coins.</p>
            </div>
          </div>

          <div className="col-span-4 lg:col-span-7">
            <h3 className="sr-only">Stake, delegate or validate</h3>
            <ol className="m-0 list-none border-t border-[var(--line-2)] p-0">
              {STAKE.map((e, i) => (
                <Row key={e.title} e={e} n={`5.${i + 1}`} />
              ))}
            </ol>

            <h3 className="t-label mt-[var(--space-l)]">Your wallet does more than mine</h3>
            <ol className="mt-4 grid list-none border-t border-[var(--line-2)] p-0 sm:grid-cols-2">
              {MORE.map((e, i) => (
                <Tile key={e.title} e={e} n={`5.${i + 4}`} />
              ))}
            </ol>
            <p className="t-small mt-6 text-[var(--fg-4)]">
              Staking and quest points count only for coins earned by mining, and quests count once an account has 5 correct
              answers.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
