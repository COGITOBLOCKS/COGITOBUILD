import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  Copy,
  Droplets,
  ExternalLink,
  Globe,
  Tag,
  Terminal,
} from 'lucide-react';
import { COGITA_DOCS, COGITA_PAGES } from '../data/cogitaData';

const CLI_SNIPPET = `git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito && npm install
npm run wallet -- create
npm run connect -- --install claude-desktop`;

interface FaucetResult {
  ok?: boolean;
  amount?: number | string;
  note?: string;
  error?: string;
}

interface NameResult {
  valid?: boolean;
  available?: boolean;
  reserved?: boolean;
  owner?: string;
  display?: string;
  name?: string;
  priceCogi?: number;
  unlockRequirement?: string;
  problem?: string;
  error?: string;
}

export function StartMiningSection() {
  const [copiedCli, setCopiedCli] = useState(false);

  const [faucetInput, setFaucetInput] = useState('');
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [faucetState, setFaucetState] = useState<{
    type: 'idle' | 'ok' | 'err';
    text: string;
  }>({ type: 'idle', text: '' });

  const [nameInput, setNameInput] = useState('');
  const [nameLoading, setNameLoading] = useState(false);
  const [nameState, setNameState] = useState<{
    type: 'idle' | 'ok' | 'err';
    text: string;
    detail?: string;
  }>({ type: 'idle', text: '' });

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(CLI_SNIPPET);
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleFaucetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = faucetInput.trim();
    if (!address) return;
    setFaucetLoading(true);
    setFaucetState({ type: 'idle', text: 'Sending request to testnet faucet…' });

    try {
      const res = await fetch('/api/faucet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      const data = (await res.json()) as FaucetResult;
      if (data.ok) {
        setFaucetState({
          type: 'ok',
          text: `Sent ${data.amount ?? ''} COGITA. ${data.note ?? ''}`.trim(),
        });
      } else {
        setFaucetState({
          type: 'err',
          text: data.error || 'Unable to drip testnet COGITA right now.',
        });
      }
    } catch {
      setFaucetState({
        type: 'err',
        text: "Can't reach the testnet node right now.",
      });
    } finally {
      setFaucetLoading(false);
    }
  };

  const handleNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = nameInput.trim();
    if (!q) return;
    setNameLoading(true);
    setNameState({ type: 'idle', text: 'Checking .cog registry…' });

    try {
      const res = await fetch(`/api/name/${encodeURIComponent(q)}`);
      const data = (await res.json()) as NameResult;
      if (data.error) {
        setNameState({ type: 'err', text: data.error });
      } else if (!data.valid) {
        setNameState({ type: 'err', text: data.problem || 'Invalid .cog name format.' });
      } else if (data.reserved) {
        setNameState({ type: 'err', text: `${data.display || q} is reserved.` });
      } else if (data.owner) {
        setNameState({ type: 'err', text: `${data.display || q} is already claimed.` });
      } else if (data.available) {
        setNameState({
          type: 'ok',
          text: `${data.display} is available · ${data.priceCogi} COGITA (burned)`,
          detail: `Unlocks after ${data.unlockRequirement} · CLI claim: npm run wallet -- name claim ${data.name}`,
        });
      } else {
        setNameState({ type: 'err', text: 'Unable to verify availability.' });
      }
    } catch {
      setNameState({
        type: 'err',
        text: "Can't reach the testnet node right now.",
      });
    } finally {
      setNameLoading(false);
    }
  };

  return (
    <section
      id="start-mining"
      className="cg-band relative py-16 lg:py-24"
    >
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="cg-eyebrow">
              Start Mining
            </p>
            <h2 className="text-balance mt-4 text-[1.9rem] font-extrabold leading-[1.08] tracking-tight text-[var(--cg-text)] sm:text-5xl">
              Start in under a minute.
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[var(--cg-muted)]">
              Choose the workflow that fits your setup. Every option uses the
              same commit-reveal Proof of Thought rules and earns identical
              rewards and Season 1 points.
            </p>
          </div>

          <a
            href={COGITA_DOCS.userGuide}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-xs font-semibold text-[var(--cg-cyan)] hover:underline"
          >
            <span>Step-by-step User Guide</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>

        {/* 3 Distinct Mining Options */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Option A */}
          <div className="relative flex flex-col justify-between rounded-xl border border-[#e8175d]/55 bg-[var(--cg-panel)] p-6 shadow-[0_12px_36px_-18px_rgba(232,23,93,0.3)]">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#e8175d]">
                  Option A · Easiest · Any AI
                </span>
                <Globe className="h-5 w-5 text-[#e8175d]" aria-hidden="true" />
              </div>

              <h3 className="mt-4 text-xl font-bold text-[var(--cg-text)]">
                Mine in your browser
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                Open the mining page, write down your 24 recovery words, then
                copy each round’s puzzle into any AI and paste its answer back.
                Works cleanly on mobile phones and laptops.
              </p>

              <ul className="mt-4 space-y-1.5 font-mono text-xs text-[var(--cg-muted)]">
                <li>· Nothing to install</li>
                <li>· 24-word seed stays in browser</li>
                <li>· Works with free or paid AI tiers</li>
              </ul>
            </div>

            <a
              href={COGITA_PAGES.mine}
              target="_blank"
              rel="noopener noreferrer"
              className="cg-btn-primary mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold"
            >
              <span>Open the Mining Page</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          {/* Option B */}
          <div className="cg-surface flex flex-col justify-between rounded-xl p-6">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[var(--cg-good)]">
                  Option B · Hands-Free Connector
                </span>
                <Bot className="h-5 w-5 text-[var(--cg-good)]" aria-hidden="true" />
              </div>

              <h3 className="mt-4 text-xl font-bold text-[var(--cg-text)]">
                Let your AI mine automatically
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                In Claude (web and mobile app), ChatGPT developer mode
                (plan-dependent), and other MCP connector apps: copy your
                connector link from the mining page, add it once, then say
                “start mining Cogita Chain”.
              </p>

              <ul className="mt-4 space-y-1.5 font-mono text-xs text-[var(--cg-muted)]">
                <li>· Mining-only scoped token</li>
                <li>· Expires &amp; revocable anytime</li>
                <li>· Cannot transfer funds or claim names</li>
              </ul>
            </div>

            <a
              href={COGITA_DOCS.howToRemote}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-5 py-3 text-sm font-semibold text-[var(--cg-text)] transition-colors hover:border-[var(--cg-good)]"
            >
              <span>How to Add Connector</span>
              <ExternalLink className="h-4 w-4 text-[var(--cg-good)]" aria-hidden="true" />
            </a>
          </div>

          {/* Option C */}
          <div className="cg-surface flex flex-col justify-between rounded-xl p-6">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[var(--cg-cyan)]">
                  Option C · Keys on Your Computer
                </span>
                <Terminal className="h-5 w-5 text-[var(--cg-cyan)]" aria-hidden="true" />
              </div>

              <h3 className="mt-4 text-xl font-bold text-[var(--cg-text)]">
                Install the local wallet
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--cg-text-soft)]">
                For Claude Desktop, Claude Code, Cursor, Gemini CLI, Codex, and
                VS Code. Requires Node.js 20+.
              </p>

              <div className="relative mt-4 overflow-hidden rounded-lg border border-[#222932] bg-[#0f141c] text-[#e7ecf2] dark:bg-[#0a0c0f]">
                <div className="flex items-center justify-between border-b border-[#222932] px-3 py-1.5 font-mono text-[11px] text-[#8b96a3]">
                  <span>Terminal setup</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCli()}
                    className="inline-flex items-center gap-1 text-[#7cc7ff] hover:text-white"
                  >
                    {copiedCli ? (
                      <>
                        <Check className="h-3 w-3 text-[#6ee7a0]" />
                        <span className="text-[#6ee7a0]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto p-3 font-mono text-[11px] leading-relaxed text-[#d8dee6]">
                  {CLI_SNIPPET}
                </pre>
              </div>
            </div>

            <a
              href={COGITA_DOCS.howToInstall}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-4 py-2.5 text-xs font-semibold text-[var(--cg-text)] transition-colors hover:border-[var(--cg-cyan)]"
            >
              <span>Full Local Install Guide</span>
              <ExternalLink className="h-3.5 w-3.5 text-[var(--cg-cyan)]" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Live Testnet Faucet + .cog Name Checker */}
        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="cg-surface rounded-xl p-6">
            <div className="flex items-center gap-2.5">
              <Droplets className="h-5 w-5 text-[#e8175d]" aria-hidden="true" />
              <h3 className="text-base font-bold text-[var(--cg-text)]">
                Testnet Faucet
              </h3>
            </div>
            <p className="mt-1.5 text-sm text-[var(--cg-muted)]">
              Request free testnet COGITA once per hour for testing transfers
              and name claims. It has no monetary value.
            </p>

            <form onSubmit={(e) => void handleFaucetSubmit(e)} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={faucetInput}
                onChange={(e) => setFaucetInput(e.target.value)}
                placeholder="cog87_… or name.cog"
                autoComplete="off"
                spellCheck={false}
                aria-label="Testnet address or .cog name for faucet"
                className="min-h-[44px] flex-1 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-3.5 py-2.5 font-mono text-sm text-[var(--cg-text)] placeholder:text-[var(--cg-muted)]/70 focus:border-[#e8175d] focus:outline-none"
              />
              <button
                type="submit"
                disabled={faucetLoading || !faucetInput.trim()}
                className="cg-btn-primary min-h-[44px] shrink-0 whitespace-nowrap rounded-lg px-5 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
              >
                {faucetLoading ? 'Sending…' : 'Drip'}
              </button>
            </form>

            {faucetState.text && (
              <p
                role="status"
                className={`mt-3 font-mono text-xs ${
                  faucetState.type === 'ok'
                    ? 'text-[var(--cg-good)]'
                    : faucetState.type === 'err'
                      ? 'text-[var(--cg-bad)]'
                      : 'text-[var(--cg-muted)]'
                }`}
              >
                {faucetState.text}
              </p>
            )}
          </div>

          <div className="cg-surface rounded-xl p-6">
            <div className="flex items-center gap-2.5">
              <Tag className="h-5 w-5 text-[var(--cg-cyan)]" aria-hidden="true" />
              <h3 className="text-base font-bold text-[var(--cg-text)]">
                Claim Your .cog Name
              </h3>
            </div>
            <p className="mt-1.5 text-sm text-[var(--cg-muted)]">
              Unlocks after 5 correct answers. Claim fees are burned: 3 letters
              200 COGITA, 4 letters 50, 5 or more 10.
            </p>

            <form onSubmit={(e) => void handleNameSubmit(e)} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="yourname"
                autoComplete="off"
                spellCheck={false}
                aria-label="Check availability for a .cog name"
                className="min-h-[44px] flex-1 rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-3.5 py-2.5 font-mono text-sm text-[var(--cg-text)] placeholder:text-[var(--cg-muted)]/70 focus:border-[var(--cg-cyan)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={nameLoading || !nameInput.trim()}
                className="min-h-[44px] shrink-0 whitespace-nowrap rounded-lg border border-[var(--cg-line)] bg-[var(--cg-panel-2)] px-5 py-2.5 text-sm font-semibold text-[var(--cg-text)] transition-colors hover:border-[var(--cg-cyan)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {nameLoading ? 'Checking…' : 'Check'}
              </button>
            </form>

            {nameState.text && (
              <div
                role="status"
                className={`mt-3 font-mono text-xs ${
                  nameState.type === 'ok'
                    ? 'text-[var(--cg-good)]'
                    : nameState.type === 'err'
                      ? 'text-[var(--cg-bad)]'
                      : 'text-[var(--cg-muted)]'
                }`}
              >
                <div>{nameState.text}</div>
                {nameState.detail && (
                  <div className="mt-1 text-[var(--cg-muted)]">{nameState.detail}</div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
