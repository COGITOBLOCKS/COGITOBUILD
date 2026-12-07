import { useState } from 'react';
import { ArrowUpRight, Copy, Check, Cpu, Globe, Terminal } from 'lucide-react';
import { AI_PLATFORMS, COGITA_DOCS, type AiPlatformItem } from '../data/cogitaData';

type PlatformFilter = 'all' | 'any' | 'remote' | 'local';

const MODE_LABELS: Record<PlatformFilter, string> = {
  all: 'All Platforms',
  any: 'Manual Copy & Paste',
  remote: 'Connector (Web & Mobile)',
  local: 'Local Wallet & MCP',
};

function ModeIcon({ mode }: { mode: AiPlatformItem['mode'] }) {
  if (mode === 'any') return <Globe className="h-4 w-4 text-[var(--cg-warn)]" aria-hidden="true" />;
  if (mode === 'remote') return <Cpu className="h-4 w-4 text-[var(--cg-good)]" aria-hidden="true" />;
  return <Terminal className="h-4 w-4 text-[var(--cg-cyan)]" aria-hidden="true" />;
}

export function EcosystemSection() {
  const [filter, setFilter] = useState<PlatformFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered =
    filter === 'all'
      ? AI_PLATFORMS
      : AI_PLATFORMS.filter((item) => item.mode === filter);

  const handleCopySetup = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <section id="ecosystem" className="mx-auto max-w-[1320px] px-4 py-16 sm:px-6 lg:py-24">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <p className="cg-eyebrow">
            AI Ecosystem
          </p>
          <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
            Mine from the AI you already use.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-[var(--cg-muted)]">
            Use any chat AI via copy-and-paste, add a hosted MCP connector for
            hands-free rounds in Claude or ChatGPT developer mode, or run the
            local encrypted wallet alongside Cursor, Codex, Gemini CLI, and VS
            Code.
          </p>
        </div>

        {/* Segmented Filter Control */}
        <div
          className="flex flex-wrap items-center gap-1 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-1"
          role="tablist"
          aria-label="Filter AI platforms by integration mode"
        >
          {(['all', 'any', 'remote', 'local'] as PlatformFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={`min-h-[38px] shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filter === key
                  ? 'bg-[#e8175d] text-white'
                  : 'text-[var(--cg-muted)] hover:text-[var(--cg-text)]'
              }`}
            >
              {MODE_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      {/* Mode Clarity Banner */}
      <div className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-[var(--cg-line)] bg-[var(--cg-panel-2)] p-4 text-xs sm:grid-cols-3">
        <div>
          <span className="font-mono font-semibold text-[var(--cg-warn)]">
            01. Manual AI Mining
          </span>
          <p className="mt-1 text-[var(--cg-muted)]">
            Copy each round’s prompt from the mining page into any AI chat and paste the answer back. Nothing to install.
          </p>
        </div>
        <div>
          <span className="font-mono font-semibold text-[var(--cg-good)]">
            02. Connector-Based Mining
          </span>
          <p className="mt-1 text-[var(--cg-muted)]">
            Paste your personal MCP connector URL once in Claude or ChatGPT developer mode (plan-dependent) for autonomous rounds.
          </p>
        </div>
        <div>
          <span className="font-mono font-semibold text-[var(--cg-cyan)]">
            03. Local Installed Wallet
          </span>
          <p className="mt-1 text-[var(--cg-muted)]">
            Run the full wallet locally with encrypted keys on disk and bridge to Claude Desktop, Claude Code, Cursor, Gemini CLI, Codex, or VS Code.
          </p>
        </div>
      </div>

      {/* Platform Grid */}
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((platform) => (
          <article
            key={platform.id}
            className="cg-surface flex flex-col justify-between rounded-xl p-5"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] font-mono text-sm font-bold text-[#e8175d]">
                    {platform.initials}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--cg-text)]">
                      {platform.name}
                    </h3>
                    <p className="text-xs text-[var(--cg-muted)]">{platform.by}</p>
                  </div>
                </div>
                <ModeIcon mode={platform.mode} />
              </div>

              <div className="mt-3 font-mono text-xs font-semibold text-[var(--cg-cyan)]">
                {platform.modeLabel}
              </div>

              <p className="mt-2 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                {platform.description}
              </p>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-3 py-2 font-mono text-[11px] text-[var(--cg-text)]">
                <span className="truncate">{platform.setup}</span>
                {platform.mode === 'local' && (
                  <button
                    type="button"
                    onClick={() => void handleCopySetup(platform.id, platform.setup)}
                    aria-label={`Copy setup command for ${platform.name}`}
                    className="shrink-0 text-[var(--cg-muted)] hover:text-[var(--cg-text)]"
                  >
                    {copiedId === platform.id ? (
                      <Check className="h-3.5 w-3.5 text-[var(--cg-good)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--cg-line)] pt-3 text-xs font-semibold">
                <a
                  href={platform.guideUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#e8175d] hover:underline"
                >
                  How-to guide →
                </a>
                <a
                  href={platform.appUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--cg-muted)] hover:text-[var(--cg-text)]"
                >
                  <span>{platform.mode === 'any' ? 'Open Miner' : 'Platform Info'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-6 flex flex-col justify-between gap-3 text-xs text-[var(--cg-muted)] sm:flex-row sm:items-center">
        <p className="max-w-3xl">
          Names belong to their respective owners and are shown solely to indicate where Cogita Chain’s documented workflows operate. Cogita Chain is not affiliated with or endorsed by these companies; check each app’s documentation for plan requirements.
        </p>
        <a
          href={COGITA_DOCS.userGuide}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 whitespace-nowrap font-mono font-semibold text-[var(--cg-cyan)] hover:underline"
        >
          Full User Guide on GitHub ↗
        </a>
      </div>
    </section>
  );
}
