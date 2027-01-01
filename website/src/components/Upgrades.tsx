import { useEffect, useState } from 'react';
import { UPGRADE_RELEASE, UPGRADES_PLANNED } from '../data/cogitaData';
import type { CogitaStatus, NetworkState } from '../hooks/useCogitaNetwork';
import { fmt } from '../lib/format';

export interface UpgradeView {
  id: string;
  title: string;
  /** The last block under the old rules: the upgrade applies to every block above it. */
  fromHeight: number;
  live: boolean;
}

/** The scheduled upgrades, as the node reports them; the planned list while the node is older than 0.7.0. */
export function upgradeList(status: CogitaStatus | null): UpgradeView[] {
  const src = status?.upgrades ?? UPGRADES_PLANNED;
  return src.map((u) => ({ id: u.id, title: u.title, fromHeight: u.fromHeight, live: !!status && status.height >= u.fromHeight }));
}

/** Milliseconds until `fromHeight` is made, from the node's own height and block time: a pause of the chain moves it later. */
export function msUntil(status: CogitaStatus, fromHeight: number, fetchedAt: number): number {
  const sinceBlock = Math.min(status.blockTimeMs, Math.max(0, fetchedAt - status.lastBlockTime));
  return Math.max(0, (fromHeight - status.height) * status.blockTimeMs - sinceBlock - (Date.now() - fetchedAt));
}

export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 86400)}d ${two(Math.floor(s / 3600) % 24)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
}

/** Re-renders once a second while `on`: for the one countdown on screen, nothing else ticks. */
export function useSecondTick(on: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [on]);
}

/** The next upgrade still to come, or null when all are live. */
export function nextUpgrade(status: CogitaStatus | null): UpgradeView | null {
  return upgradeList(status).find((u) => !u.live) ?? null;
}

/** One line for the hero: the next upgrade and a countdown to it; once it is live, the next one; then what is live. */
export function UpgradeCountdown({ network }: { network: NetworkState }) {
  const { status, lastUpdatedAt } = network;
  const next = nextUpgrade(status);
  const counting = !!status && !!lastUpdatedAt && !!next;
  useSecondTick(counting);
  const list = upgradeList(status);
  if (!next) {
    if (!status || !list.length) return null;
    return (
      <p className="blocktime" data-state="active">
        <span>Dovetail, batched answers, fees, private transfers and the storage rule are live</span>
        <span className="t-data fg-3">since blocks {list.map((u) => fmt(u.fromHeight + 1)).join(' and ')}</span>
      </p>
    );
  }
  const left = counting ? msUntil(status!, next.fromHeight, lastUpdatedAt!) : null;
  const done = list.filter((u) => u.live);
  return (
    <p className="blocktime" data-state="counting">
      <span>
        {done.length > 0 && <>{done.map((u) => u.title).join(', ')}: live. </>}
        {next.title} go live after block {fmt(next.fromHeight)}
      </span>
      {left !== null && (
        <span className="t-data" role="timer">
          {left > 0 ? clock(left) : 'switching now'}
        </span>
      )}
    </p>
  );
}

/** For whoever runs a node: the version and programs to have before the next upgrade height. Nothing once all are live. */
export function NodeUpgradeNote({ network, className = '' }: { network: NetworkState; className?: string }) {
  const next = nextUpgrade(network.status);
  if (!next) return null;
  return (
    <p className={`t-small max-w-[62ch] border-l-2 border-[var(--accent)] pl-4 ${className}`}>
      <strong className="text-[var(--fg)]">Running a node?</strong> Update it to version {UPGRADE_RELEASE} and build the Dovetail and
      private-pool programs before block {fmt(next.fromHeight)}: run the validator installer again, and it does both. A node on an older
      version stops following the chain at that block. Keep a little COGITA unstaked too: from then on, heartbeats pay a small fee.{' '}
      <a className="link" href="/docs/upgrade-2027-01">
        <span className="rule">Upgrade steps</span>
      </a>
    </p>
  );
}

/** For miners, chat and hosted ones too: the storage helper to run before the storage rule. Nothing once it is live. */
export function MinerStorageNote({ network, className = '' }: { network: NetworkState; className?: string }) {
  const rule = upgradeList(network.status).find((u) => u.id === 'storage-rule');
  if (!rule || rule.live) return null;
  return (
    <p className={`t-small max-w-[62ch] border-l-2 border-[var(--accent)] pl-4 ${className}`}>
      <strong className="text-[var(--fg)]">Mining after block {fmt(rule.fromHeight)} needs shared storage.</strong> Every miner, chat miners included,
      runs the storage helper on a computer that stays on and shares 100 MB to 2 GB. Without it, mining halts for that account.{' '}
      <a className="link" href="/docs/storage-rule">
        <span className="rule">Set up the storage helper</span>
      </a>
    </p>
  );
}
