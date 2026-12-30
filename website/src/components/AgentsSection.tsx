import { onTabListKey } from '../lib/tabs';
import { useState } from 'react';
import { AI_PLATFORMS, COGITA_DOCS, COGITA_PAGES, type AiPlatformItem } from '../data/cogitaData';
import { copyText } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { Icon } from './Icon';

type Filter = 'all' | AiPlatformItem['mode'];

const MODES: Array<{ key: AiPlatformItem['mode']; n: string; name: string; body: string }> = [
  {
    key: 'any',
    n: 'A',
    name: 'Copy and paste',
    body: 'Copy the round’s puzzle from the mining page into any chat AI, then paste its answer back. Nothing to install, any phone or browser.',
  },
  {
    key: 'remote',
    n: 'B',
    name: 'Hosted connector',
    body: 'Paste your personal MCP connector link once into Claude, or ChatGPT developer mode where your plan allows, and it mines round after round.',
  },
  {
    key: 'local',
    n: 'C',
    name: 'Local wallet',
    body: 'Run the wallet on your own machine with encrypted keys on disk, and bridge it to Claude Desktop, Claude Code, Cursor, Gemini CLI, Codex or VS Code.',
  },
];

export function AgentsSection() {
  const [filter, setFilter] = useState<Filter>('all');
  const [copied, setCopied] = useState<string | null>(null);
  const rows = filter === 'all' ? AI_PLATFORMS : AI_PLATFORMS.filter((p) => p.mode === filter);

  const copy = async (id: string, text: string) => {
    if (await copyText(text)) {
      setCopied(id);
      window.setTimeout(() => setCopied((c) => (c === id ? null : c)), 1800);
    }
  };

  return (
    <section id="agents" data-scene="agents" className="chapter" aria-labelledby="agents-title">
      <div className="wrap">
        <ChapterHead n="04" name="AI agents" aside="Three ways in, one puzzle" />

        <div className="grid12 gap-y-8">
          <div className="col-span-4 lg:col-span-8">
            <Kinetic as="h2" id="agents-title" className="t-chapter" text="Mine with the AI *you already use.*" />
          </div>
        </div>

        <ol className="mt-[var(--space-l)] grid list-none gap-px p-0 md:grid-cols-3">
          {MODES.map((m) => (
            <li key={m.key} className="border-t border-[var(--line-2)] pt-5 md:pr-8">
              <span className="t-data text-[var(--fg-3)]">{m.n}</span>
              <h3 className="t-h3 mt-3">{m.name}</h3>
              <p className="t-small mt-3 max-w-[38ch]">{m.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-[var(--space-l)] flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <h3 className="t-label">Where the documented workflows run</h3>
          <div className="tabs" role="tablist" aria-label="Filter AI platforms by way in" onKeyDown={onTabListKey}>
            {(
              [
                ['all', 'All'],
                ['any', 'A · Copy and paste'],
                ['remote', 'B · Connector'],
                ['local', 'C · Local'],
              ] as Array<[Filter, string]>
            ).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} tabIndex={filter === k ? 0 : -1} aria-controls="agents-list" onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div id="agents-list" role="tabpanel" className="mt-6">
        <ul className="m-0 list-none border-t border-[var(--line-2)] p-0">
          {rows.map((p) => {
            const mode = MODES.find((m) => m.key === p.mode)!;
            return (
              <li key={p.id} className="grid grid-cols-[2rem_1fr] gap-x-4 gap-y-3 border-b border-[var(--line)] py-4 lg:grid-cols-[2rem_minmax(0,3fr)_minmax(0,4fr)_minmax(0,3fr)] lg:items-baseline">
                <span className="t-data text-[var(--fg-3)]">{mode.n}</span>
                <div className="min-w-0">
                  <h4 className="text-[var(--step-lead)] font-medium leading-tight tracking-[-0.01em]">{p.name}</h4>
                  <p className="mt-1 text-[var(--step-meta)] text-[var(--fg-3)]">{p.by}</p>
                </div>
                <div className="col-start-2 min-w-0 lg:col-start-auto">
                  <p className="t-small text-[var(--fg-2)]">{p.description}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="t-data min-w-0 truncate text-[var(--step-meta)] text-[var(--fg-3)]">{p.setup}</code>
                    {p.mode === 'local' && (
                      <button type="button" className="ctl ctl-sm shrink-0" onClick={() => void copy(p.id, p.setup)} aria-label={`Copy setup command for ${p.name}`}>
                        <Icon name={copied === p.id ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                        {copied === p.id ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="col-start-2 flex min-w-0 flex-wrap gap-x-6 lg:col-start-auto lg:justify-end">
                  <a className="link" href={p.guideUrl} {...(p.guideUrl.startsWith('/') ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
                    <span className="rule">How-to guide</span>
                    <Icon name="arrow-ur" className="ico" />
                  </a>
                  <a className="link link-quiet" href={p.appUrl} {...(p.appUrl.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                    <span>{p.mode === 'any' ? 'Open the miner' : 'Platform info'}</span>
                    <Icon name="arrow-ur" className="ico" />
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
        </div>

        <div className="mt-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <p className="t-small max-w-[78ch] text-[var(--fg-4)]">
            Names belong to their respective owners and are shown only to indicate where Cogita Chain’s documented workflows
            operate. Cogita Chain is not affiliated with or endorsed by these companies; check each app’s documentation for plan
            requirements.
          </p>
          <div className="flex shrink-0 gap-6">
            <a className="link" href={COGITA_DOCS.userGuide}>
              <span className="rule">Full user guide</span>
              <Icon name="arrow-ur" className="ico" />
            </a>
            <a className="link" href={COGITA_PAGES.mine}>
              <span className="rule">Get a connector link</span>
              <Icon name="arrow" className="ico" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
