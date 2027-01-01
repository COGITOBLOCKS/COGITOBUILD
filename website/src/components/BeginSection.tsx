import { useEffect, useState } from 'react';
import { COGITA_DOCS, COGITA_DOWNLOADS, COGITA_PAGES } from '../data/cogitaData';
import { copyText } from '../lib/format';
import { Kinetic } from '../motion/Kinetic';
import { ChapterHead } from './ChapterHead';
import { ActArrow, Icon } from './Icon';
import { MinerStorageNote } from './Upgrades';
import type { NetworkState } from '../hooks/useCogitaNetwork';

const CLI = `git clone https://github.com/COGITOBLOCKS/COGITOBUILD.git cogito
cd cogito && npm install
npm run wallet -- create
npm run connect -- --install claude-desktop`;

type Msg = { type: 'idle' | 'ok' | 'err'; text: string; detail?: string };
type Os = 'windows' | 'mac';

const DESKTOP: Array<{ os: Os; name: string; href: string; file: string; notes: string[]; guide: string }> = [
  {
    os: 'windows',
    name: 'Windows',
    href: COGITA_DOWNLOADS.windows,
    file: 'Installer (.exe) · Windows 10 and 11',
    notes: ['Installs for your account only, no admin rights needed.', 'If Windows says it protected your PC, choose More info, then Run anyway.'],
    guide: COGITA_DOWNLOADS.windowsGuide,
  },
  {
    os: 'mac',
    name: 'Mac',
    href: COGITA_DOWNLOADS.mac,
    file: 'Disk image (.dmg) · Apple silicon and Intel',
    notes: ['Drag Cogita Wallet to Applications.', 'The first time, open System Settings, Privacy & Security, and choose Open Anyway.'],
    guide: COGITA_DOWNLOADS.macGuide,
  },
];

function Note({ m }: { m: Msg }) {
  if (!m.text) return null;
  const tone = m.type === 'ok' ? 'var(--good)' : m.type === 'err' ? 'var(--bad)' : 'var(--fg-3)';
  return (
    <div role="status" className="mt-3 border-l-2 pl-3 text-[var(--step-small)]" style={{ borderColor: tone }}>
      <div className="text-[var(--fg)]">{m.text}</div>
      {m.detail && <div className="t-data mt-1 text-[var(--step-meta)] text-[var(--fg-3)]">{m.detail}</div>}
    </div>
  );
}

export function BeginSection({ network }: { network: NetworkState }) {
  const [copied, setCopied] = useState(false);
  const [faucetIn, setFaucetIn] = useState('');
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [faucet, setFaucet] = useState<Msg>({ type: 'idle', text: '' });
  const [nameIn, setNameIn] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [name, setName] = useState<Msg>({ type: 'idle', text: '' });
  const [os, setOs] = useState<Os | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    if (/Windows/i.test(ua)) setOs('windows');
    else if (/Macintosh|Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua)) setOs('mac');
  }, []);

  const drip = async (e: React.FormEvent) => {
    e.preventDefault();
    const address = faucetIn.trim();
    if (!address) return;
    setFaucetBusy(true);
    setFaucet({ type: 'idle', text: 'Asking the testnet faucet…' });
    try {
      const res = await fetch('/api/faucet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address }) });
      const d = (await res.json()) as { ok?: boolean; amount?: number | string; note?: string; error?: string };
      setFaucet(d.ok ? { type: 'ok', text: `Sent ${d.amount ?? ''} COGITA. ${d.note ?? ''}`.trim() } : { type: 'err', text: d.error || 'The faucet cannot drip right now.' });
    } catch {
      setFaucet({ type: 'err', text: 'The testnet node cannot be reached right now.' });
    } finally {
      setFaucetBusy(false);
    }
  };

  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = nameIn.trim();
    if (!q) return;
    setNameBusy(true);
    setName({ type: 'idle', text: 'Checking the .cog registry…' });
    try {
      const res = await fetch(`/api/name/${encodeURIComponent(q)}`);
      const d = (await res.json()) as {
        valid?: boolean; available?: boolean; reserved?: boolean; owner?: string; display?: string; name?: string;
        priceCogi?: number; unlockRequirement?: string; problem?: string; error?: string;
      };
      if (d.error) setName({ type: 'err', text: d.error });
      else if (!d.valid) setName({ type: 'err', text: d.problem || 'That is not a valid .cog name.' });
      else if (d.reserved) setName({ type: 'err', text: `${d.display || q} is reserved.` });
      else if (d.owner) setName({ type: 'err', text: `${d.display || q} is already claimed.` });
      else if (d.available)
        setName({
          type: 'ok',
          text: `${d.display} is available. Buying it would cost ${d.priceCogi} COGITA (burned).`,
          detail: `Only a check: nothing was bought or charged. To buy it, open the wallet and pick “Buy a .cog name”; it asks you to confirm first. Unlocks after ${d.unlockRequirement}.`,
        });
      else setName({ type: 'err', text: 'Availability could not be confirmed.' });
    } catch {
      setName({ type: 'err', text: 'The testnet node cannot be reached right now.' });
    } finally {
      setNameBusy(false);
    }
  };

  return (
    <section id="start-mining" data-scene="begin" className="chapter" aria-labelledby="begin-title">
      <div className="wrap">
        <ChapterHead n="06" name="Start mining" aside="Under a minute, any AI" />

        <div className="grid12 gap-y-8">
          <div className="col-span-4 lg:col-span-8">
            <Kinetic as="h2" id="begin-title" className="t-chapter" text="Give your AI *a round.*" />
          </div>
          <p className="t-body col-span-4 max-w-[42ch] lg:col-span-4 lg:self-end">
            Every way in follows the same commit-reveal rules and earns the same rewards and Season 1 points. Choose the one
            that fits how you already work.
          </p>
        </div>
        <MinerStorageNote network={network} className="mt-6" />

        {/* The three ways */}
        <ol className="mt-[var(--space-l)] list-none border-t border-[var(--line-2)] p-0">
          <li className="grid12 gap-y-4 border-b border-[var(--line)] py-10">
            <span className="t-data col-span-4 text-[var(--fg-3)] lg:col-span-1">A</span>
            <div className="col-span-4 lg:col-span-6">
              <h3 className="t-h2">Mine in your browser</h3>
              <p className="t-body mt-4 max-w-[48ch]">
                Open the mining page, write down your 24 recovery words, then copy each round’s puzzle into any AI and paste
                its answer back. Nothing to install; your recovery words stay in the browser; free or paid AI both work.
              </p>
            </div>
            <div className="col-span-4 flex items-end lg:col-span-4 lg:col-start-9 lg:justify-end">
              <a className="act" href={COGITA_PAGES.mine}>
                Open the mining page <ActArrow />
              </a>
            </div>
          </li>
          <li className="grid12 gap-y-4 border-b border-[var(--line)] py-10">
            <span className="t-data col-span-4 text-[var(--fg-3)] lg:col-span-1">B</span>
            <div className="col-span-4 lg:col-span-6">
              <h3 className="t-h3">Let your AI mine on its own</h3>
              <p className="t-small mt-3 max-w-[52ch] text-[var(--fg-2)]">
                In Claude (web and mobile), ChatGPT developer mode where your plan allows, and other MCP connector apps: copy
                your connector link from the mining page, add it once, then say “start mining Cogita Chain”. The link carries a
                mining-only key that expires, can be revoked any time, and can never move coins or claim names.
              </p>
            </div>
            <div className="col-span-4 flex items-end lg:col-span-4 lg:col-start-9 lg:justify-end">
              <a className="link" href={COGITA_DOCS.howToRemote}>
                <span className="rule">How to add the connector</span>
                <Icon name="arrow-ur" className="ico" />
              </a>
            </div>
          </li>
          <li className="grid12 gap-y-4 border-b border-[var(--line)] py-10">
            <span className="t-data col-span-4 text-[var(--fg-3)] lg:col-span-1">C</span>
            <div className="col-span-4 lg:col-span-4">
              <h3 className="t-h3">Keep the keys on your computer</h3>
              <p className="t-small mt-3 max-w-[44ch] text-[var(--fg-2)]">
                The local wallet for Claude Desktop, Claude Code, Cursor, Gemini CLI, Codex and VS Code. Needs Node.js 20 or
                newer.
              </p>
              <a className="link mt-2" href={COGITA_DOCS.howToInstall}>
                <span className="rule">Full local install guide</span>
                <Icon name="arrow-ur" className="ico" />
              </a>
            </div>
            <div className="col-span-4 lg:col-span-6 lg:col-start-7">
              <div className="term">
                <div className="term-bar">
                  <span>Terminal</span>
                  <button
                    type="button"
                    className="ctl ctl-sm"
                    onClick={async () => {
                      if (await copyText(CLI)) {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1800);
                      }
                    }}
                    aria-label="Copy the local wallet setup commands"
                  >
                    <Icon name={copied ? 'check' : 'copy'} className="h-3.5 w-3.5" />
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <pre>{CLI}</pre>
              </div>
            </div>
          </li>
        </ol>

        {/* Tools: faucet and names */}
        <div className="mt-[var(--space-l)] grid12 gap-y-12">
          <div className="col-span-4 lg:col-span-5">
            <h3 className="t-label">Testnet faucet</h3>
            <p className="t-small mt-2 max-w-[44ch]">
              Free testnet COGITA once an hour, for trying transfers and name claims. It has no monetary value.
            </p>
            <form onSubmit={(e) => void drip(e)} className="mt-5 flex gap-2">
              <label htmlFor="faucet-in" className="sr-only">
                Testnet address or .cog name for the faucet
              </label>
              <input id="faucet-in" className="field" value={faucetIn} onChange={(e) => setFaucetIn(e.target.value)} placeholder="cog87_… or name.cog" autoComplete="off" spellCheck={false} />
              <button type="submit" className="ctl shrink-0" disabled={faucetBusy || !faucetIn.trim()}>
                {faucetBusy ? 'Sending…' : 'Drip'}
              </button>
            </form>
            <Note m={faucet} />
          </div>
          <div className="col-span-4 lg:col-span-5 lg:col-start-8">
            <h3 className="t-label">Claim a .cog name</h3>
            <p className="t-small mt-2 max-w-[44ch]">
              Unlocks after 5 correct answers. The fee is burned: 200 COGITA for 3 letters, 50 for 4, 10 for 5 or more.
            </p>
            <form onSubmit={(e) => void check(e)} className="mt-5 flex gap-2">
              <label htmlFor="name-in" className="sr-only">
                Check whether a .cog name is available
              </label>
              <input id="name-in" className="field" value={nameIn} onChange={(e) => setNameIn(e.target.value)} placeholder="yourname" autoComplete="off" spellCheck={false} />
              <button type="submit" className="ctl shrink-0" disabled={nameBusy || !nameIn.trim()}>
                {nameBusy ? 'Checking…' : 'Check'}
              </button>
            </form>
            <Note m={name} />
          </div>
        </div>

        {/* Downloads */}
        <div id="download" className="mt-[var(--space-xl)] scroll-mt-24">
          <div className="grid12 gap-y-6">
            <h3 className="t-h2 col-span-4 lg:col-span-6">
              Or keep the wallet <span className="brukt">on your desk.</span>
            </h3>
            <p className="t-small col-span-4 max-w-[46ch] text-[var(--fg-2)] lg:col-span-5 lg:col-start-8 lg:self-end">
              The desktop app or the extension for Chrome, Edge and Brave. Both are free, open source, built from the public
              code by GitHub Actions, and the same wallet as the web version with the AI chat built in.
            </p>
          </div>
          <ul className="mt-10 grid list-none gap-x-[var(--gutter)] border-t border-[var(--line-2)] p-0 lg:grid-cols-2">
            {DESKTOP.map((d) => (
              <li key={d.os} className="border-b border-[var(--line)] py-7">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h4 className="t-h3">{d.name}</h4>
                  {os === d.os && <span className="t-label text-[var(--fg)]">This computer</span>}
                </div>
                <p className="t-data mt-2 text-[var(--step-meta)] text-[var(--fg-3)]">{d.file}</p>
                <ul className="mt-4 grid list-none gap-1.5 p-0 text-[var(--step-small)] text-[var(--fg-2)]">
                  {d.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
                <div className="mt-5 flex flex-wrap gap-3">
                  <a className="ctl" href={d.href}>
                    <Icon name="download" className="h-4 w-4" /> Download for {d.name}
                  </a>
                  <a className="ctl" href={COGITA_DOWNLOADS.extension}>
                    <Icon name="download" className="h-4 w-4" /> Chrome extension
                  </a>
                  <a className="link link-quiet" href={d.guide}>
                    <span>{d.name} install guide</span>
                    <Icon name="arrow-ur" className="ico" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
          <p className="t-small mt-4">Extension: unzip, open chrome://extensions, turn on Developer mode, then Load unpacked.</p>
          <div className="mt-4 flex flex-wrap gap-x-8">
            <a className="link" href={COGITA_PAGES.wallet}>
              <span className="rule">Or use it in your browser, nothing to install</span>
              <Icon name="arrow" className="ico" />
            </a>
            <a className="link" href={COGITA_DOWNLOADS.allReleases}>
              <span className="rule">All downloads and SHA-256 checksums</span>
              <Icon name="arrow-ur" className="ico" />
            </a>
            <a className="link" href={COGITA_DOCS.howToDownloadWallet}>
              <span className="rule">Step-by-step guide</span>
              <Icon name="arrow-ur" className="ico" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
