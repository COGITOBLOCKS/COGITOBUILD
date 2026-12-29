import { useEffect, useState } from 'react';
import { BLOCK_TIME_UPGRADE } from '../data/cogitaData';
import type { CogitaStatus, NetworkState } from '../hooks/useCogitaNetwork';
import { fmt } from '../lib/format';

const seconds = (ms: number) => String(ms / 1000);
/** The block time the network runs at now, as the node reports it: "20 s blocks", then "8 s blocks". */
export const blockTimeLabel = (status: CogitaStatus) => `${seconds(status.blockTimeMs)} s blocks`;

/** Milliseconds until the last block at the old speed. Uses the node's own height, so a pause moves it. */
function msLeft(status: CogitaStatus, fromHeight: number, fetchedAt: number): number {
  const sinceBlock = Math.min(status.blockTimeMs, Math.max(0, fetchedAt - status.lastBlockTime));
  return Math.max(0, (fromHeight - status.height) * status.blockTimeMs - sinceBlock - (Date.now() - fetchedAt));
}

function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 86400)}d ${two(Math.floor(s / 3600) % 24)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
}

/** Countdown to the faster blocks. Turns into a plain statement by itself once the node reports the switch. */
export function BlockTimeCountdown({ network }: { network: NetworkState }) {
  const { status, lastUpdatedAt } = network;
  const [, tick] = useState(0);
  const up = status?.upgrade ?? { ...BLOCK_TIME_UPGRADE, active: false };
  const counting = !!status && !!lastUpdatedAt && !up.active;
  useEffect(() => {
    if (!counting) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [counting]);

  // A private devnet has no switch planned.
  if (status && !up.active && up.fromHeight - status.height > 1_000_000) return null;
  if (up.active) {
    return (
      <p className="blocktime" data-state="active">
        <span className="t-data">Blocks every {seconds(up.blockTimeMs)} seconds</span>
        <span className="fg-3">Faster since block {fmt(up.fromHeight)}</span>
      </p>
    );
  }
  const left = counting ? msLeft(status, up.fromHeight, lastUpdatedAt) : null;
  return (
    <p className="blocktime" data-state="counting">
      <span>
        Blocks go from {status ? seconds(status.blockTimeMs) : 20} to {seconds(up.blockTimeMs)} seconds at block {fmt(up.fromHeight)}
      </span>
      {left !== null && (
        <span className="t-data" role="timer">
          {left > 0 ? clock(left) : 'switching now'}
        </span>
      )}
    </p>
  );
}
