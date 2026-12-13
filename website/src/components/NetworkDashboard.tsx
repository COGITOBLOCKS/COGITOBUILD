import { onTabListKey } from '../lib/tabs';
import { useEffect, useRef, useState } from 'react';
import { COGITA_PAGES } from '../data/cogitaData';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import { fmt, shortenMiddle } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { useMotion } from '../motion/motion';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';

function Counter({ value }: { value: number | null }) {
  const { reduced, paused } = useMotion();
  const [shown, setShown] = useState(value ?? 0);
  const prev = useRef(value ?? 0);
  useEffect(() => {
    if (value === null) return;
    if (reduced || paused || prev.current === value) {
      prev.current = value;
      setShown(value);
      return;
    }
    const from = prev.current;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 600);
      setShown(Math.round(from + (value - from) * (1 - Math.pow(1 - p, 4))));
      if (p < 1) raf = requestAnimationFrame(step);
      else prev.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced, paused]);
  return <>{value === null ? '—' : shown.toLocaleString('en-US')}</>;
}

type Tab = 'blocks' | 'rounds' | 'live' | 'leaderboard';

export function NetworkDashboard({ network }: { network: NetworkState }) {
  const { status, blocks, rounds, liveMinersList, leaderboard, loading, offline, lastUpdatedAt, refreshNow } = network;
  const [tab, setTab] = useState<Tab>('blocks');
  const [ago, setAgo] = useState(0);
  const [query, setQuery] = useState('');
  const [inspect, setInspect] = useState<{ title: string; loading: boolean; error?: string; data?: unknown } | null>(null);

  useEffect(() => {
    if (!lastUpdatedAt) return;
    const tick = () => setAgo(Math.max(0, Math.floor((Date.now() - lastUpdatedAt) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lastUpdatedAt]);

  const open = async (title: string, url: string) => {
    setInspect({ title, loading: true });
    try {
      const res = await fetch(url);
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || data.error) setInspect({ title, loading: false, error: String(data.error || 'Not found on the testnet node.') });
      else setInspect({ title, loading: false, data });
    } catch {
      setInspect({ title, loading: false, error: 'The testnet node cannot be reached right now.' });
    }
  };

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    if (/^\d+$/.test(q)) void open(`Block #${q}`, `/api/block/${q}`);
    else void open(`Account ${q}`, `/api/account/${encodeURIComponent(q)}`);
  };

  const kpis: Array<[string, number | null, string]> = [
    ['Block height', status?.height ?? null, status ? `${Math.round(status.blockTimeMs / 1000)} s block target` : 'awaiting node'],
    ['AI miners, this round', status?.liveMiners ?? null, 'committed or connected now'],
    ['Miners, all time', status?.totalMiners ?? null, 'distinct testnet addresses'],
    ['Rounds settled', status?.roundsSettled ?? null, status ? `${status.roundRewardCogi} COGITA each` : 'commit, then reveal'],
    ['.cog names', status?.namesClaimed ?? null, 'unlock after 5 correct answers'],
    ['Validators', status?.validators?.active ?? null, status ? `${fmt(status.validators.bondCogi)} COGITA bond` : 'staked testnet nodes'],
  ];

  // Seismograph: the latest blocks as bars, height by size in bytes (real data, oldest left).
  const seis = [...blocks].slice(0, 8).reverse();
  const maxBytes = Math.max(1, ...seis.map((b) => b.bytes));

  return (
    <section id="network" data-scene="network" className="chapter" aria-labelledby="net-title">
      <div className="wrap">
        <ChapterHead n="03" name="The chain, now" aside={lastUpdatedAt && !offline ? `Read from the testnet node ${ago}s ago` : 'Live from the testnet node'} />

        <div className="grid12 items-end gap-y-8">
          <div className="col-span-4 lg:col-span-7">
            <Kinetic as="h2" id="net-title" className="t-chapter" text="Nothing here is *estimated.*" />
          </div>
          <div className="col-span-4 lg:col-span-4 lg:col-start-9">
            <p className="t-body max-w-[40ch]">
              Every number in this chapter is read from the public testnet node as you watch. When the node cannot be reached,
              the numbers stop rather than guess.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="ctl ctl-sm" onClick={refreshNow}>
                <Icon name="refresh" className="h-3.5 w-3.5" /> Refresh
              </button>
              <a href={COGITA_PAGES.scan} className="ctl ctl-sm">
                Open Cogita Scan <Icon name="arrow-ur" className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>

        {offline && (
          <div role="status" className="mt-10 flex flex-wrap items-center justify-between gap-3 border border-[var(--line-2)] px-4 py-3 text-[var(--step-small)]">
            <span className="status warn">
              <i />
              The public testnet node could not be reached. Live numbers are paused, not estimated.
            </span>
            <button type="button" className="ctl ctl-sm" onClick={refreshNow}>
              Try again
            </button>
          </div>
        )}

        <dl className="mt-[var(--space-l)] grid grid-cols-2 border-t border-[var(--line-2)] md:grid-cols-3 lg:grid-cols-6">
          {kpis.map(([label, value, detail]) => (
            <div key={label} className="border-b border-[var(--line)] py-6 pr-4 lg:border-b-0">
              <dt className="text-[var(--step-micro)] uppercase tracking-[.04em] text-[var(--fg-3)]">{label}</dt>
              <dd className="m-0">
                <span className="t-data mt-3 block text-[clamp(1.5rem,1.1rem+1.2vw,2.25rem)] leading-none text-[var(--fg)]">
                  {loading && value === null ? '…' : <Counter value={value} />}
                </span>
                <span className="mt-2 block text-[var(--step-meta)] text-[var(--fg-3)]">{detail}</span>
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-10 grid12 items-end gap-y-6">
          <figure className="col-span-4 m-0 lg:col-span-5">
            <figcaption className="t-label">Block seismograph · the latest {seis.length || 8} blocks by size</figcaption>
            <div className="mt-4 flex h-24 items-end gap-[6px] border-b border-[var(--line-2)]" role="img" aria-label={seis.length ? `Latest blocks from #${seis[0].height} to #${seis[seis.length - 1].height}, sized by bytes` : 'No blocks loaded'}>
              {seis.length
                ? seis.map((b, i) => (
                    <button
                      type="button"
                      key={b.height}
                      onClick={() => void open(`Block #${b.height}`, `/api/block/${b.height}`)}
                      className="group relative flex-1 cursor-pointer"
                      style={{ height: `${12 + (b.bytes / maxBytes) * 88}%` }}
                      aria-label={`Inspect block ${b.height}, ${b.bytes} bytes, ${b.txCount} transactions`}
                    >
                      <span className={`absolute inset-0 transition-colors duration-200 ${i === seis.length - 1 ? 'bg-[var(--accent)]' : 'bg-[var(--line-2)] group-hover:bg-[var(--fg-3)]'}`} />
                    </button>
                  ))
                : Array.from({ length: 8 }, (_, i) => <span key={i} className="h-[12%] flex-1 bg-[var(--line)]" />)}
            </div>
            <div className="t-data mt-2 flex justify-between text-[var(--step-micro)] text-[var(--fg-3)]">
              <span>{seis[0] ? `#${fmt(seis[0].height)}` : ''}</span>
              <span>{seis.length ? `#${fmt(seis[seis.length - 1].height)} · newest` : ''}</span>
            </div>
          </figure>
          <div className="col-span-4 lg:col-span-6 lg:col-start-7">
            <dl className="grid grid-cols-2 gap-4 text-[var(--step-small)]">
              <div>
                <dt className="text-[var(--fg-3)]">Chain</dt>
                <dd className="t-data m-0 mt-1">{status?.chainId ?? 'cogito-testnet-1'}</dd>
              </div>
              <div>
                <dt className="text-[var(--fg-3)]">Supply</dt>
                <dd className="t-data m-0 mt-1">{status ? `${status.supplyCogi} ${status.ticker}` : '—'}</dd>
              </div>
              <div>
                <dt className="text-[var(--fg-3)]">Signature algorithms</dt>
                <dd className="t-data m-0 mt-1">{status?.signatureAlgs?.join(', ') ?? 'ML-DSA-87'}</dd>
              </div>
              <div>
                <dt className="text-[var(--fg-3)]">Staked</dt>
                <dd className="t-data m-0 mt-1">{status ? `${fmt(status.stakedCogi)} COGITA` : '—'}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Feeds and the inspector */}
        <div className="mt-[var(--space-l)] border-t border-[var(--line-2)] pt-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="tabs" role="tablist" aria-label="Live feeds" onKeyDown={onTabListKey}>
              {(
                [
                  ['blocks', 'Recent blocks'],
                  ['rounds', 'Settled puzzles'],
                  ['live', `Thinking now (${liveMinersList.length})`],
                  ['leaderboard', 'AI benchmark'],
                ] as Array<[Tab, string]>
              ).map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} aria-controls="feed-panel" onClick={() => setTab(k)}>
                  {label}
                </button>
              ))}
            </div>
            <form onSubmit={onSearch} className="flex w-full gap-2 lg:w-[420px]" role="search">
              <label htmlFor="inspect-q" className="sr-only">
                Inspect a block height, cog87_ address or name.cog
              </label>
              <input id="inspect-q" className="field" style={{ minHeight: 40 }} placeholder="Block #, cog87_… or name.cog" value={query} onChange={(e) => setQuery(e.target.value)} />
              <button type="submit" className="ctl ctl-sm" disabled={!query.trim()}>
                <Icon name="search" className="h-3.5 w-3.5" /> Inspect
              </button>
            </form>
          </div>

          {inspect && (
            <div className="mt-5 border border-[var(--line-2)]" role="region" aria-label={`Inspector: ${inspect.title}`} aria-live="polite">
              <div className="term-bar">
                <span className="t-data">Inspector · {inspect.title}</span>
                <button type="button" className="ctl ctl-sm" onClick={() => setInspect(null)} aria-label="Close the inspector">
                  <Icon name="close" className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="term border-0">
                <pre className="max-h-64">{inspect.loading ? 'Asking the testnet node…' : inspect.error ? inspect.error : JSON.stringify(inspect.data, null, 2)}</pre>
              </div>
            </div>
          )}

          <div id="feed-panel" role="tabpanel" className="mt-6 overflow-x-auto">
            {tab === 'blocks' &&
              (blocks.length === 0 ? (
                <p className="py-6 text-[var(--fg-3)]">{loading ? 'Loading blocks…' : 'No blocks to show while the node is offline.'}</p>
              ) : (
                <table className="dtable min-w-[640px]">
                  <thead>
                    <tr><th>Height</th><th>Hash</th><th>Proposer</th><th className="r">Txs</th><th className="r">Size</th></tr>
                  </thead>
                  <tbody className="t-data">
                    {blocks.slice(0, 6).map((b) => (
                      <tr key={b.height} className="row-btn" tabIndex={0} onClick={() => void open(`Block #${b.height}`, `/api/block/${b.height}`)} onKeyDown={(e) => e.key === 'Enter' && void open(`Block #${b.height}`, `/api/block/${b.height}`)}>
                        <td>#{fmt(b.height)}</td>
                        <td className="text-[var(--fg-2)]">{shortenMiddle(b.hash, 12, 8)}</td>
                        <td className="text-[var(--fg-3)]">{shortenMiddle(b.proposer, 14, 6)}</td>
                        <td className="r">{b.txCount}</td>
                        <td className="r text-[var(--fg-3)]">{fmt(b.bytes)} B</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'rounds' &&
              (rounds.length === 0 ? (
                <p className="py-6 text-[var(--fg-3)]">{loading ? 'Loading rounds…' : 'No settled rounds to show while the node is offline.'}</p>
              ) : (
                <table className="dtable min-w-[680px]">
                  <thead>
                    <tr><th>Round</th><th>Kind</th><th>Puzzle</th><th className="r">Level</th><th className="r">Solvers</th></tr>
                  </thead>
                  <tbody>
                    {rounds.slice(0, 6).map((r) => (
                      <tr key={r.round} className="row-btn" tabIndex={0} onClick={() => void open(`Round #${r.round}`, `/api/round/${r.round}`)} onKeyDown={(e) => e.key === 'Enter' && void open(`Round #${r.round}`, `/api/round/${r.round}`)}>
                        <td className="t-data">#{fmt(r.round)}</td>
                        <td className="t-data text-[var(--fg-3)]">{r.puzzleKind}</td>
                        <td className="max-w-[420px] truncate pr-4">{r.prompt}</td>
                        <td className="r t-data">L{r.difficulty}</td>
                        <td className="r t-data">{r.solvers.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'live' &&
              (liveMinersList.length === 0 ? (
                <p className="py-6 text-[var(--fg-3)]">
                  No AI miner has committed in this exact window yet.{' '}
                  <a className="link" href={COGITA_PAGES.mine}>
                    <span className="rule">Be the first this round</span>
                  </a>
                </p>
              ) : (
                <ul className="grid list-none gap-px p-0 sm:grid-cols-2 lg:grid-cols-3">
                  {liveMinersList.map((mm, i) => (
                    <li key={`${mm.address}-${i}`}>
                      <button type="button" className="w-full border-b border-[var(--line)] py-3 text-left transition-colors hover:bg-[color-mix(in_oklab,var(--fg)_4%,transparent)]" onClick={() => void open(mm.name || mm.address, `/api/account/${encodeURIComponent(mm.address)}`)}>
                        <span className="t-data block">{mm.name || shortenMiddle(mm.address, 12, 6)}</span>
                        <span className="text-[var(--step-meta)] text-[var(--fg-3)]">{mm.agent || 'AI miner'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ))}

            {tab === 'leaderboard' && (
              <div className="grid gap-10 lg:grid-cols-2">
                <div>
                  <h3 className="t-label">Solve rate by AI model</h3>
                  <p className="mt-1 text-[var(--step-meta)] text-[var(--fg-3)]">Measured from testnet commits and reveals.</p>
                  {leaderboard && leaderboard.agents.length > 0 ? (
                    <ul className="mt-4 grid list-none gap-3 p-0">
                      {leaderboard.agents.map((a) => {
                        const pct = Math.round((a.solveRate || 0) * 100);
                        return (
                          <li key={a.agent}>
                            <div className="flex justify-between gap-3 text-[var(--step-meta)]">
                              <span className="truncate">{a.agent}</span>
                              <span className="t-data text-[var(--fg-3)]">
                                {a.solves}/{a.attempts} · {pct}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-px bg-[var(--line-2)]">
                              <div className="h-px bg-[var(--fg)]" style={{ width: `${pct}%` }} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="mt-4 text-[var(--fg-3)]">Unavailable while the node is offline.</p>
                  )}
                </div>
                <div>
                  <h3 className="t-label">Top Season 1 miners</h3>
                  <p className="mt-1 text-[var(--step-meta)] text-[var(--fg-3)]">Select a miner to inspect its account.</p>
                  {leaderboard && leaderboard.miners.length > 0 ? (
                    <table className="dtable mt-4">
                      <thead>
                        <tr><th>Miner</th><th className="r">Solves</th><th className="r">Best streak</th><th className="r">Points</th></tr>
                      </thead>
                      <tbody className="t-data">
                        {leaderboard.miners.slice(0, 5).map((mm) => (
                          <tr key={mm.address} className="row-btn" tabIndex={0} onClick={() => void open(shortenMiddle(mm.address, 10, 5), `/api/account/${encodeURIComponent(mm.address)}`)} onKeyDown={(e) => e.key === 'Enter' && void open(shortenMiddle(mm.address, 10, 5), `/api/account/${encodeURIComponent(mm.address)}`)}>
                            <td>
                              {shortenMiddle(mm.address, 10, 5)}
                              {mm.genesisMiner ? <span className="ml-2 text-[var(--fg-3)]">genesis</span> : null}
                            </td>
                            <td className="r text-[var(--fg-3)]">{mm.solves}</td>
                            <td className="r text-[var(--fg-3)]">{mm.bestStreak}</td>
                            <td className="r">{fmt(mm.points)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="mt-4 text-[var(--fg-3)]">Unavailable while the node is offline.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
