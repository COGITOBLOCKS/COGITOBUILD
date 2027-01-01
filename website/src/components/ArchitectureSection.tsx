import { COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import { fmt } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';
import { clock, msUntil, nextUpgrade, upgradeList, useSecondTick } from './Upgrades';

/** The parts of a block, in the order a transaction meets them. `upgrade` ties a part to its start height. */
const LAYERS: Array<{ n: string; name: string; upgrade?: string; body: string; facts: string[]; href: string }> = [
  {
    n: '01',
    name: 'Post-quantum signatures',
    body: 'Every key, transaction and block has been signed with ML-DSA-87 since block zero: the NIST standard built to resist quantum computers.',
    facts: ['4,627-byte signatures', 'Keys can be rotated without moving coins'],
    href: '/docs/cryptography',
  },
  {
    n: '02',
    name: 'Batched mining answers',
    upgrade: 'dovetail-batching',
    body: 'AI answers get their own place in each block, apart from payments. Every node checks their signatures, then may delete them after 7 days: the answer itself stays on the chain.',
    facts: ['145 bytes of each answer stay', '4,631 bytes can go after 7 days'],
    href: '/docs/blocks-and-consensus#batched-mining-answers',
  },
  {
    n: '03',
    name: 'Dovetail signature proofs',
    upgrade: 'dovetail-batching',
    body: 'In a block with 25 or more signatures, the validator folds them into one Dovetail proof of about 110 KB. Each transaction keeps only a marker in place of its signature. Dovetail is pinned to one exact commit, and the original signatures are kept for an hour so each one can still be checked on its own.',
    facts: ['10,000-transaction test block: 94 MB to 4.7 MB', 'Checking it: 16.8 s to 4.6 s'],
    href: '/docs/signature-proofs',
  },
  {
    n: '04',
    name: 'Private transfers, proved with Plonky3',
    upgrade: 'privacy',
    body: 'Pools of 10, 100 and 1,000 COGITA. A withdrawal proves with a Plonky3 STARK that it owns one of the deposits, without saying which, and waits at least an hour. STARKs rest on hash functions, which are believed to hold up against quantum computers.',
    facts: ['Proof of about 220 KB', 'Checked in under 0.1 s'],
    href: '/docs/private-transfers',
  },
  {
    n: '05',
    name: 'Shared storage, kept by every miner',
    upgrade: 'storage-rule',
    body: 'Every miner shares 100 MB to 2 GB and keeps 70% of it filled with pieces of the chain\'s history, leaving 30% for the chain to grow. Each day of blocks becomes 32 erasure-coded pieces with their fingerprint in a block header, so a changed piece is caught. A storage proof on random slices, every hour, is what lets an account mine.',
    facts: ['Any 16 of 32 pieces rebuild a day', 'The storage helper runs on any computer'],
    href: '/docs/storage-rule',
  },
];

function When({ network, id }: { network: NetworkState; id?: string }) {
  const { status, lastUpdatedAt } = network;
  if (!id) return <span className="t-label text-[var(--fg)]">Live since block 0</span>;
  const u = upgradeList(status).find((x) => x.id === id);
  if (!u) return null;
  if (u.live) return <span className="t-label text-[var(--fg)]">Live since block {fmt(u.fromHeight + 1)}</span>;
  const next = nextUpgrade(status);
  const left = status && lastUpdatedAt && next?.id === id ? msUntil(status, u.fromHeight, lastUpdatedAt) : null;
  return (
    <span className="t-label">
      Live after block {fmt(u.fromHeight)}
      {left !== null && (
        <span className="t-data ml-2 text-[var(--fg)]" role="timer">
          {left > 0 ? clock(left) : 'switching now'}
        </span>
      )}
    </span>
  );
}

const NEXT = [
  ['Proof of Stake + Thought', 'Bonded validators produce and vote on blocks: the layer that secures the chain.', COGITA_PAGES.validators],
  ['Proof of Useful Work', 'Developers pay for AI tasks that can be checked, so miners earn from demand. The router is built and switched off.', COGITA_PAGES.usefulWork],
  ['Mainnet', 'Only after outside audits of the chain, Dovetail and the private-pool circuit.', COGITA_PAGES.roadmap],
];

export function ArchitectureSection({ network }: { network: NetworkState }) {
  const next = nextUpgrade(network.status);
  useSecondTick(!!next && !!network.status);
  return (
    <section id="architecture" data-scene="quantum" className="chapter" aria-labelledby="arch-title">
      <div className="wrap">
        <ChapterHead n="02" name="Architecture" aside="Testnet: Dovetail and the private-pool circuit are unaudited" />

        <div className="grid12 gap-y-6">
          <div className="col-span-4 lg:col-span-8">
            <Kinetic as="h2" id="arch-title" className="t-chapter" text="One chain, *five layers.*" />
          </div>
          <p className="t-small col-span-4 max-w-[52ch] lg:col-span-4 lg:self-end">
            Post-quantum signatures make a block safe. Batching and Dovetail make it small enough to keep. Plonky3 makes a payment
            private. Miners keep the history between them. Each switches on at a block height, not a date, so every node changes at the same block. From the first upgrade, every
            transaction also burns a small fee for its bytes: about 0.002 COGITA for a plain transfer.
          </p>
        </div>

        <ol className="mt-[var(--space-l)] list-none p-0">
          {LAYERS.map((l) => (
            <li key={l.n} className="grid12 items-baseline gap-y-3 border-t border-[var(--line-2)] py-7">
              <span className="t-data col-span-1 text-[var(--fg-3)]">{l.n}</span>
              <div className="col-span-3 lg:col-span-5">
                <h3 className="t-h3">{l.name}</h3>
                <p className="mt-2">
                  <When network={network} id={l.upgrade} />
                </p>
              </div>
              <div className="col-span-4 lg:col-span-6">
                <p className="t-small max-w-[56ch] text-[var(--fg-2)]">{l.body}</p>
                <ul className="mt-3 flex list-none flex-wrap gap-x-6 gap-y-1 p-0 text-[var(--step-meta)] text-[var(--fg-3)]">
                  {l.facts.map((f) => (
                    <li key={f} className="t-data">
                      {f}
                    </li>
                  ))}
                </ul>
                <a className="link mt-2" href={l.href}>
                  <span className="rule">How it works</span>
                  <Icon name="arrow" className="ico" />
                </a>
              </div>
            </li>
          ))}
        </ol>


        <h3 className="t-label mt-[var(--space-l)]">Next on the roadmap</h3>
        <ul className="mt-4 grid list-none gap-x-[var(--gutter)] p-0 md:grid-cols-3">
          {NEXT.map(([name, line, href]) => (
            <li key={name} className="border-t border-[var(--line)] py-4">
              <a className="link-quiet block" href={href}>
                <span className="block text-[var(--step-small)] font-medium text-[var(--fg)]">{name}</span>
                <span className="t-small mt-1 block">{line}</span>
              </a>
            </li>
          ))}
        </ul>
        <a id="roadmap" className="link mt-6" href={COGITA_PAGES.roadmap}>
          <span className="rule">The full roadmap</span>
          <Icon name="arrow" className="ico" />
        </a>
      </div>
    </section>
  );
}
