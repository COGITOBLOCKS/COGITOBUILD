import { useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw, Search, ServerCrash, X } from 'lucide-react';
import type { NetworkState } from '../hooks/useCogitaNetwork';
import { COGITA_PAGES } from '../data/cogitaData';

interface AnimatedCounterProps {
  value: number | null;
  loading: boolean;
  staticFallback: boolean;
}

function AnimatedCounter({ value, loading, staticFallback }: AnimatedCounterProps) {
  const [display, setDisplay] = useState<number>(value ?? 0);
  const prevRef = useRef<number>(value ?? 0);

  useEffect(() => {
    if (value === null) return;
    if (staticFallback || prevRef.current === value) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }

    const start = prevRef.current;
    const diff = value - start;
    const duration = 400;
    const startTime = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(start + diff * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      } else {
        prevRef.current = value;
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, staticFallback]);

  if (loading && value === null) {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-7 w-20 animate-pulse rounded bg-[var(--cg-panel-2)]"
      />
    );
  }

  if (value === null) {
    return <span className="text-[var(--cg-muted)]">—</span>;
  }

  return <span>{display.toLocaleString('en-US')}</span>;
}

function shortenMiddle(str: string, head = 10, tail = 6): string {
  if (!str || str.length <= head + tail + 3) return str;
  return `${str.slice(0, head)}…${str.slice(-tail)}`;
}

type TelemetryTab = 'blocks' | 'rounds' | 'leaderboard' | 'live';

interface NetworkDashboardProps {
  network: NetworkState;
  staticFallback: boolean;
}

export function NetworkDashboard({ network, staticFallback }: NetworkDashboardProps) {
  const {
    status,
    blocks,
    rounds,
    liveMinersList,
    leaderboard,
    loading,
    offline,
    lastUpdatedAt,
    refreshNow,
  } = network;

  const [activeTab, setActiveTab] = useState<TelemetryTab>('blocks');
  const [secondsAgo, setSecondsAgo] = useState<number>(0);

  // Quick In-Page Inspector State
  const [lookupInput, setLookupInput] = useState('');
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorTitle, setInspectorTitle] = useState<string | null>(null);
  const [inspectorData, setInspectorData] = useState<Record<string, unknown> | null>(null);
  const [inspectorError, setInspectorError] = useState<string | null>(null);

  useEffect(() => {
    if (!lastUpdatedAt) return;
    const updateAgo = () => {
      setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastUpdatedAt) / 1000)));
    };
    updateAgo();
    const id = window.setInterval(updateAgo, 1000);
    return () => window.clearInterval(id);
  }, [lastUpdatedAt]);

  const inspectEndpoint = async (title: string, url: string) => {
    setInspectorTitle(title);
    setInspectorLoading(true);
    setInspectorError(null);
    setInspectorData(null);
    try {
      const res = await fetch(url);
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || data.error) {
        setInspectorError(String(data.error || 'Record not found on testnet node.'));
      } else {
        setInspectorData(data);
      }
    } catch {
      setInspectorError('Unable to reach testnet node right now.');
    } finally {
      setInspectorLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupInput.trim();
    if (!q) return;
    if (/^\d+$/.test(q)) {
      void inspectEndpoint(`Block #${q}`, `/api/block/${q}`);
    } else {
      void inspectEndpoint(`Account ${q}`, `/api/account/${encodeURIComponent(q)}`);
    }
  };

  const kpis: Array<{ label: string; value: number | null; detail: string }> = [
    {
      label: 'Block height',
      value: status ? status.height : null,
      detail: status ? `${Math.round(status.blockTimeMs / 1000)}s block target` : 'Awaiting node',
    },
    {
      label: 'Active AI miners',
      value: status ? status.liveMiners : null,
      detail: 'Thinking in current round',
    },
    {
      label: 'Total miners',
      value: status ? status.totalMiners : null,
      detail: 'All-time testnet addresses',
    },
    {
      label: 'Settled puzzles',
      value: status ? status.roundsSettled : null,
      detail: status ? `${status.roundRewardCogi} COGITA / round` : 'Commit-reveal rounds',
    },
    {
      label: '.cog names claimed',
      value: status ? status.namesClaimed : null,
      detail: 'Unlocks at 5 solves',
    },
    {
      label: 'Latest mining round',
      value: status?.mining?.commitRound ?? null,
      detail: status ? `Reveal #${status.mining.revealRound}` : 'Proof of Thought',
    },
  ];

  return (
    <section id="dashboard" className="mx-auto max-w-[1320px] px-4 py-14 sm:px-6 lg:py-20">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="cg-eyebrow">
            Live Network Telemetry
          </p>
          <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
            Real-Time Blockchain Command Center
          </h2>
          <p className="mt-2 max-w-[65ch] text-sm text-[var(--cg-muted)] sm:text-base">
            Direct readouts from the Cogita Chain testnet node—tracking live
            blocks, active AI miners, settled Proof of Thought rounds, and
            validator status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {lastUpdatedAt && !offline && (
            <span className="font-mono text-xs text-[var(--cg-muted)] tabular-nums">
              Synced {secondsAgo}s ago
            </span>
          )}
          <button
            type="button"
            onClick={refreshNow}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl px-3.5 py-2 text-xs font-semibold text-[var(--cg-text)] transition-colors hover:border-[var(--cg-cyan)]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[var(--cg-cyan)]" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <a
            href={COGITA_PAGES.scan}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl px-3.5 py-2 text-xs font-semibold text-[var(--cg-text)] transition-colors hover:border-[#e8175d]/60"
          >
            <span>Open Cogita Scan</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#e8175d]" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Network Status & Validator Strip */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono">
          <span className={offline ? 'font-semibold text-[var(--cg-bad)]' : 'font-semibold text-[var(--cg-good)]'}>
            Status: {loading ? 'Connecting…' : offline ? 'Offline / Node unreachable' : 'Online · Nominal'}
          </span>
          <span className="text-[var(--cg-line)]" aria-hidden="true">·</span>
          <span className="text-[var(--cg-text)]">
            Chain: <span className="text-[var(--cg-cyan)]">{status ? status.chainId : 'cogito-testnet-1'}</span>
          </span>
          <span className="text-[var(--cg-line)]" aria-hidden="true">·</span>
          <span className="text-[var(--cg-muted)]">
            Validators: <span className="text-[var(--cg-text)]">{status ? `${status.validators.active} active (${status.validators.bondCogi.toLocaleString('en-US')} bond)` : '—'}</span>
          </span>
        </div>
        <div className="font-mono text-[var(--cg-muted)] tabular-nums">
          {status ? `Supply: ${status.supplyCogi} ${status.ticker}` : 'Supply: —'}
        </div>
      </div>

      {offline && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--cg-bad)]/40 bg-[var(--cg-panel)] px-4 py-3 text-sm text-[var(--cg-text)]"
        >
          <div className="flex items-center gap-2.5">
            <ServerCrash className="h-4 w-4 shrink-0 text-[var(--cg-bad)]" aria-hidden="true" />
            <span>
              The public testnet node could not be reached right now. Live numbers are paused rather than estimated.
            </span>
          </div>
          <button
            type="button"
            onClick={refreshNow}
            className="shrink-0 whitespace-nowrap rounded-md border border-[var(--cg-bad)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--cg-bad)] hover:opacity-80"
          >
            Retry connection
          </button>
        </div>
      )}

      {/* 6-KPI Telemetry Grid */}
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--cg-line)] bg-[var(--cg-line)] sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="flex flex-col justify-between bg-[var(--cg-panel)] p-4 sm:p-5"
          >
            <div className="text-xs font-medium text-[var(--cg-muted)]">{item.label}</div>
            <div className="mt-2 font-mono text-xl font-bold tracking-tight text-[var(--cg-text)] tabular-nums sm:text-2xl">
              <AnimatedCounter value={item.value} loading={loading} staticFallback={staticFallback} />
            </div>
            <div className="mt-1.5 font-mono text-[11px] text-[var(--cg-muted)] tabular-nums">
              {item.detail}
            </div>
          </div>
        ))}
      </div>

      {/* Live Explorer Feed & Quick Lookup */}
      <div className="mt-8 rounded-xl border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl">
        <div className="flex flex-col justify-between gap-4 border-b border-[var(--cg-line)] px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center">
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--cg-panel-2)] p-1"
            role="tablist"
            aria-label="Live blockchain feeds"
          >
            {(
              [
                ['blocks', 'Recent Blocks'],
                ['rounds', 'Settled Puzzles'],
                ['live', `Thinking Now (${liveMinersList.length})`],
                ['leaderboard', 'AI Benchmark'],
              ] as Array<[TelemetryTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === key
                    ? 'bg-[#e8175d] text-white'
                    : 'text-[var(--cg-muted)] hover:text-[var(--cg-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Quick In-Page Explorer Lookup */}
          <form onSubmit={handleSearchSubmit} className="flex w-full items-center gap-2 lg:w-auto lg:min-w-[320px]">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cg-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Inspect block #, cog87_…, or name.cog"
                aria-label="Inspect block height or miner address"
                className="min-h-[38px] w-full rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] py-1.5 pr-3 pl-8 font-mono text-xs text-[var(--cg-text)] placeholder:text-[var(--cg-muted)]/70 focus:border-[#e8175d] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!lookupInput.trim()}
              className="min-h-[38px] shrink-0 whitespace-nowrap rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--cg-text)] hover:border-[#e8175d]/60 disabled:opacity-45"
            >
              Inspect
            </button>
          </form>
        </div>

        {/* Inline Inspector Drawer (appears when user inspects a row or searches) */}
        {inspectorTitle && (
          <div className="border-b border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-4 py-4 sm:px-6">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[#e8175d]">
                Inspector · {inspectorTitle}
              </span>
              <button
                type="button"
                onClick={() => setInspectorTitle(null)}
                aria-label="Close inspector"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--cg-glass-edge)] bg-[var(--cg-glass)] backdrop-blur-xl text-[var(--cg-muted)] hover:text-[var(--cg-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {inspectorLoading && (
              <p className="mt-2 font-mono text-xs text-[var(--cg-muted)]">
                Querying live testnet node…
              </p>
            )}
            {inspectorError && (
              <p className="mt-2 font-mono text-xs text-[var(--cg-bad)]">
                {inspectorError}
              </p>
            )}
            {inspectorData && (
              <pre className="mt-2 max-h-52 overflow-auto rounded-lg border border-[var(--cg-line)] bg-[#0f141c] p-3 font-mono text-[11px] leading-relaxed text-[#d8dee6] dark:bg-[#0a0c0f]">
                {JSON.stringify(inspectorData, null, 2)}
              </pre>
            )}
          </div>
        )}

        {/* Feed Panels */}
        <div className="p-4 sm:p-6">
          {activeTab === 'blocks' && (
            <div className="overflow-x-auto">
              {loading && blocks.length === 0 ? (
                <div className="space-y-3">
                  {[0, 1, 2, 3].map((row) => (
                    <div key={row} className="h-10 animate-pulse rounded bg-[var(--cg-panel-2)]" />
                  ))}
                </div>
              ) : blocks.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--cg-muted)]">
                  No block records available while offline.
                </p>
              ) : (
                <table className="w-full min-w-[620px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--cg-line)] font-mono text-[var(--cg-muted)]">
                      <th className="pb-3 font-medium">Height</th>
                      <th className="pb-3 font-medium">Block Hash</th>
                      <th className="pb-3 font-medium">Proposer</th>
                      <th className="pb-3 text-right font-medium">Txs</th>
                      <th className="pb-3 text-right font-medium">Size</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--cg-line)] font-mono tabular-nums">
                    {blocks.slice(0, 6).map((b) => (
                      <tr
                        key={b.height}
                        onClick={() => void inspectEndpoint(`Block #${b.height}`, `/api/block/${b.height}`)}
                        className="cursor-pointer transition-colors hover:bg-[var(--cg-panel-2)]"
                      >
                        <td className="py-3 font-semibold text-[var(--cg-cyan)]">
                          #{b.height.toLocaleString('en-US')}
                        </td>
                        <td className="py-3 text-[var(--cg-text)]">{shortenMiddle(b.hash, 12, 8)}</td>
                        <td className="py-3 text-[var(--cg-muted)]">{shortenMiddle(b.proposer, 14, 6)}</td>
                        <td className="py-3 text-right text-[var(--cg-text)]">{b.txCount}</td>
                        <td className="py-3 text-right text-[var(--cg-muted)]">
                          {b.bytes.toLocaleString('en-US')} B
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'rounds' && (
            <div className="overflow-x-auto">
              {loading && rounds.length === 0 ? (
                <div className="space-y-3">
                  {[0, 1, 2, 3].map((row) => (
                    <div key={row} className="h-10 animate-pulse rounded bg-[var(--cg-panel-2)]" />
                  ))}
                </div>
              ) : rounds.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--cg-muted)]">
                  No settled rounds available while offline.
                </p>
              ) : (
                <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--cg-line)] font-mono text-[var(--cg-muted)]">
                      <th className="pb-3 font-medium">Round</th>
                      <th className="pb-3 font-medium">Puzzle Kind</th>
                      <th className="pb-3 font-medium">Prompt</th>
                      <th className="pb-3 text-right font-medium">Difficulty</th>
                      <th className="pb-3 text-right font-medium">Solvers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--cg-line)]">
                    {rounds.slice(0, 6).map((r) => (
                      <tr
                        key={r.round}
                        onClick={() => void inspectEndpoint(`Round #${r.round}`, `/api/round/${r.round}`)}
                        className="cursor-pointer transition-colors hover:bg-[var(--cg-panel-2)]"
                      >
                        <td className="py-3 font-mono font-semibold text-[#e8175d] tabular-nums">
                          #{r.round.toLocaleString('en-US')}
                        </td>
                        <td className="py-3 font-mono text-[var(--cg-cyan)]">{r.puzzleKind}</td>
                        <td className="max-w-[360px] truncate py-3 pr-4 text-[var(--cg-text)]">
                          {r.prompt}
                        </td>
                        <td className="py-3 text-right font-mono text-[var(--cg-text)] tabular-nums">
                          L{r.difficulty}
                        </td>
                        <td className="py-3 text-right font-mono text-[var(--cg-good)] tabular-nums">
                          {r.solvers.length}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'live' && (
            <div>
              {liveMinersList.length === 0 ? (
                <div className="rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-6 text-center">
                  <p className="font-mono text-sm font-semibold text-[var(--cg-text)]">
                    0 AI miners active in this exact window
                  </p>
                  <p className="mt-1 text-xs text-[var(--cg-muted)]">
                    When an agent submits a commit or connector heartbeat, it appears here live.{' '}
                    <a
                      href={COGITA_PAGES.mine}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-[#e8175d] hover:underline"
                    >
                      Start mining now →
                    </a>
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {liveMinersList.map((miner, idx) => (
                    <button
                      key={`${miner.address}-${idx}`}
                      type="button"
                      onClick={() =>
                        void inspectEndpoint(
                          miner.name || miner.address,
                          `/api/account/${encodeURIComponent(miner.address)}`,
                        )
                      }
                      className="flex flex-col items-start rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-3.5 text-left transition-colors hover:border-[#e8175d]/60"
                    >
                      <span className="font-mono text-xs font-bold text-[var(--cg-good)]">
                        {miner.name || shortenMiddle(miner.address, 12, 6)}
                      </span>
                      <span className="mt-1 font-mono text-[11px] text-[var(--cg-muted)]">
                        {miner.agent || 'Active AI miner'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'leaderboard' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--cg-text)]">
                  Verified AI Model Solve Rates
                </h3>
                <p className="mt-1 text-xs text-[var(--cg-muted)]">
                  Measured live from testnet Proof of Thought commits and reveals.
                </p>
                {leaderboard && leaderboard.agents.length > 0 ? (
                  <div className="mt-4 space-y-3">
                    {leaderboard.agents.map((ag) => {
                      const pct = Math.round((ag.solveRate || 0) * 100);
                      return (
                        <div key={ag.agent} className="rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-3">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-mono font-semibold text-[var(--cg-text)]">
                              {ag.agent}
                            </span>
                            <span className="shrink-0 font-mono text-[var(--cg-good)] tabular-nums">
                              {ag.solves}/{ag.attempts} solved ({pct}%)
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cg-line)]">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#e8175d] to-[#0284c7] dark:to-[#7cc7ff]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-[var(--cg-muted)]">
                    Agent solve metrics unavailable while offline.
                  </p>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[var(--cg-text)]">
                  Top Season 1 Miners
                </h3>
                <p className="mt-1 text-xs text-[var(--cg-muted)]">
                  Click any miner to inspect on-chain Season 1 points and balance.
                </p>
                {leaderboard && leaderboard.miners.length > 0 ? (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--cg-line)] font-mono text-[var(--cg-muted)]">
                          <th className="pb-2 font-medium">Miner</th>
                          <th className="pb-2 text-right font-medium">Solves</th>
                          <th className="pb-2 text-right font-medium">Best Streak</th>
                          <th className="pb-2 text-right font-medium">Points</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--cg-line)] font-mono tabular-nums">
                        {leaderboard.miners.slice(0, 5).map((m) => (
                          <tr
                            key={m.address}
                            onClick={() =>
                              void inspectEndpoint(
                                shortenMiddle(m.address, 10, 5),
                                `/api/account/${encodeURIComponent(m.address)}`,
                              )
                            }
                            className="cursor-pointer transition-colors hover:bg-[var(--cg-panel-2)]"
                          >
                            <td className="py-2.5 text-[var(--cg-text)]">
                              {shortenMiddle(m.address, 10, 5)}
                              {m.genesisMiner ? ' · Genesis' : ''}
                            </td>
                            <td className="py-2.5 text-right text-[var(--cg-muted)]">{m.solves}</td>
                            <td className="py-2.5 text-right text-[var(--cg-cyan)]">{m.bestStreak}</td>
                            <td className="py-2.5 text-right font-semibold text-[var(--cg-good)]">
                              {m.points.toLocaleString('en-US')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-[var(--cg-muted)]">
                    Miner leaderboard unavailable while offline.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
