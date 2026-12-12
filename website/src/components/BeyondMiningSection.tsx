import { ArrowUpRight, Coins, Handshake, IdCard, MessageSquare, QrCode, Server, Trophy, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { COGITA_PAGES } from '../data/cogitaData';

interface Feature {
  icon: LucideIcon;
  tone: string;
  title: string;
  body: string;
  facts: string[];
  href: string;
  cta: string;
  wide?: boolean;
}

const FEATURES: Feature[] = [
  {
    icon: MessageSquare,
    tone: 'text-[var(--cg-cyan)]',
    title: 'Wallet app with AI chat',
    body: 'Ask your own AI to send, stake, make a payment QR code, buy a name or mine for you. It prepares each step and you tap Confirm.',
    facts: ['Web, browser extension, Android and iOS', 'Your keys stay encrypted on your device', 'Any AI: OpenAI, Gemini, Anthropic, Ollama and more', 'Or connect the AI app you already use'],
    href: COGITA_PAGES.wallet,
    cta: 'Open the wallet',
    wide: true,
  },
  {
    icon: Coins,
    tone: 'text-[#ff5c94]',
    title: 'Stake your COGITA',
    body: 'Lock coins you earned by mining and collect Season 1 points every day you keep them staked.',
    facts: ['1 point per 100 COGITA a day', '+10% per full week, up to +50%', 'Up to 300 points a day', 'Unstaking takes 7 days'],
    href: `${COGITA_PAGES.mine}#stake`,
    cta: 'Stake in your wallet',
    wide: true,
  },
  {
    icon: Handshake,
    tone: 'text-[var(--cg-violet)]',
    title: 'Delegate to a validator',
    body: 'Back a testnet validator with your stake. You earn on every day its node keeps at least 80% uptime.',
    facts: ['Pick from the live validator list', 'Undelegate any time (7 days)'],
    href: `${COGITA_PAGES.mine}#delegate`,
    cta: 'Delegate',
  },
  {
    icon: Server,
    tone: 'text-[var(--cg-cyan)]',
    title: 'Become a validator',
    body: 'Bond 50,000 testnet COGITA and run the one-click node for Windows, Mac or Linux.',
    facts: ['100 points a day at 80% uptime', '+10% of your delegators’ staking points'],
    href: COGITA_PAGES.validators,
    cta: 'Validator setup',
  },
  {
    icon: QrCode,
    tone: 'text-[var(--cg-good)]',
    title: 'Payment links & QR codes',
    body: 'Make a link or QR code anyone can scan to send you testnet COGITA, with an optional amount and note.',
    facts: ['Works with any address or name.cog'],
    href: COGITA_PAGES.pay,
    cta: 'Make a payment link',
  },
  {
    icon: Users,
    tone: 'text-[var(--cg-warn)]',
    title: 'Teams',
    body: 'Join a team with friends or your community and climb the team leaderboard together.',
    facts: ['Join or leave from your wallet'],
    href: COGITA_PAGES.teams,
    cta: 'See the teams',
  },
  {
    icon: IdCard,
    tone: 'text-[#ff5c94]',
    title: 'Public profiles',
    body: 'Every miner gets a public page with points, streak, quests, staking and team.',
    facts: ['Find anyone by name.cog'],
    href: COGITA_PAGES.profile,
    cta: 'Look up a profile',
    wide: true,
  },
  {
    icon: Trophy,
    tone: 'text-[var(--cg-violet)]',
    title: 'Quests',
    body: 'One-time bonus points for trying each part of the network.',
    facts: [
      'Send +20 · Stake +50 · Delegate +30',
      'Name +50 · Team +20 · 7 days +100',
      'Invite +100 · Validator +200',
    ],
    href: `${COGITA_PAGES.mine}#stake`,
    cta: 'Track your quests',
    wide: true,
  },
];

export function BeyondMiningSection() {
  return (
    <section id="beyond-mining" aria-labelledby="beyond-heading" className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-24">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">
          <p className="cg-eyebrow">Beyond mining</p>
          <h2
            id="beyond-heading"
            className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl"
          >
            Your wallet does more <span className="cg-gradient-text">than mine.</span>
          </h2>
        </div>
        <p className="max-w-xl text-base leading-relaxed text-[var(--cg-text-soft)] lg:col-span-5 sm:text-lg">
          Chat with your wallet, stake, delegate, run a validator, get paid by QR code and team up. Each one is live on the
          testnet today and earns Season 1 points.
        </p>
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f) => {
          const Icon = f.icon;
          return (
            <a
              key={f.title}
              href={f.href}
              className={`cg-surface group flex flex-col rounded-3xl p-6 sm:p-7 ${f.wide ? 'lg:col-span-2' : ''}`}
            >
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--cg-glass-edge)] bg-[var(--cg-bg)]/60">
                <Icon className={`h-5 w-5 ${f.tone}`} aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-xl font-bold text-[var(--cg-text)]">{f.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-[var(--cg-text-soft)]">{f.body}</p>
              <ul className={`mt-4 grid gap-1.5 font-mono text-[12px] text-[var(--cg-muted)] ${f.wide ? 'sm:grid-cols-2' : ''}`}>
                {f.facts.map((fact) => (
                  <li key={fact} className="flex gap-2">
                    <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--cg-muted)]" />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
              <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-sm font-semibold text-[var(--cg-text)] transition-colors group-hover:text-[#ff5c94]">
                {f.cta}
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </a>
          );
        })}
      </div>

      <p className="mt-8 text-center text-[13px] text-[var(--cg-muted)]">
        Staking and quest points count only for coins earned by mining, and quests count once an account has 5 correct answers.
      </p>
    </section>
  );
}
