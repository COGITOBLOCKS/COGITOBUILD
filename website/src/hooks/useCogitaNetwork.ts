import { useCallback, useEffect, useState } from 'react';

export interface CogitaPuzzle {
  seed: string;
  version: number;
  kind: string;
  difficulty: number;
  prompt: string;
  answerFormat: string;
}

export interface CogitaStatus {
  chainId: string;
  genesisHash: string;
  signing: string;
  ticker: string;
  mode: string;
  height: number;
  tipHash: string;
  lastBlockTime: number;
  blockTimeMs: number;
  roundBlocks: number;
  /** The planned change of block time (missing on nodes older than this version). */
  upgrade?: { fromHeight: number; active: boolean; blockTimeMs: number; roundBlocks: number; roundRewardCogi?: number };
  /** The move of mining keys to Falcon-1024 and back (missing on older nodes). The node writes the words. */
  falcon?: { phase: 'off' | 'scheduled' | 'active' | 'returning' | 'returned'; notice: { headline: string; text: string } | null };
  /** This node's version and the one that carries the upgrade heights (missing on nodes older than 0.7.0). */
  nodeVersion?: string;
  upgradeRelease?: string;
  /** Scheduled upgrades: each applies to every block above fromHeight (missing on nodes older than 0.7.0). */
  upgrades?: Array<{ id: string; title: string; fromHeight: number; plannedFor: string; summary: string; live: boolean; blocksLeft: number }>;
  mining: {
    nextHeight: number;
    commitRound: number;
    commitClosesAfterHeight: number;
    blocksLeftToCommit: number;
    revealRound: number;
    revealClosesAfterHeight: number;
    puzzle: CogitaPuzzle | null;
    secondsLeftToCommit: number;
  };
  roundRewardCogi: number;
  supplyCogi: string;
  namesClaimed: number;
  burnedCogi: number;
  signatureAlgs: string[];
  mempool: number;
  liveMiners: number;
  totalMiners: number;
  roundsSettled: number;
  stakedCogi: number;
  validators: {
    active: number;
    bondCogi: number;
  };
  teams: number;
}

export interface CogitaBlock {
  height: number;
  hash: string;
  prevHash: string;
  timestamp: number;
  txCount: number;
  proposer: string;
  stateRoot: string;
  bytes: number;
}

export interface CogitaRound {
  round: number;
  puzzleKind: string;
  difficulty: number;
  commits: number;
  reveals: number;
  correct: number;
  rewardEachUnits: number;
  settledAtHeight: number;
  prompt: string;
}

export interface CogitaLiveMiner {
  address: string;
  name?: string;
  lastAgent?: string;
  round?: number;
  lastSeen?: number;
}

export interface CogitaLeaderboard {
  agents: Array<{
    agent: string;
    solves: number;
    attempts: number;
    miners: number;
    solveRate: number;
  }>;
  miners: Array<{
    address: string;
    solves: number;
    attempts: number;
    points: number;
    miningPoints: number;
    referralPoints: number;
    streak: number;
    bestStreak: number;
    lastAgent?: string;
    genesisMiner?: boolean;
  }>;
}

export interface NetworkState {
  status: CogitaStatus | null;
  blocks: CogitaBlock[];
  rounds: CogitaRound[];
  liveMinersList: CogitaLiveMiner[];
  leaderboard: CogitaLeaderboard | null;
  loading: boolean;
  offline: boolean;
  lastUpdatedAt: number | null;
  secondsLeft: number;
  newBlockPulse: number;
  refreshNow: () => void;
}

export function useCogitaNetwork(): NetworkState {
  const [status, setStatus] = useState<CogitaStatus | null>(null);
  const [blocks, setBlocks] = useState<CogitaBlock[]>([]);
  const [rounds, setRounds] = useState<CogitaRound[]>([]);
  const [liveMinersList, setLiveMinersList] = useState<CogitaLiveMiner[]>([]);
  const [leaderboard, setLeaderboard] = useState<CogitaLeaderboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [deadlineMs, setDeadlineMs] = useState<number>(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [newBlockPulse, setNewBlockPulse] = useState<number>(0);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error('Status unavailable');
      const data = (await res.json()) as CogitaStatus;
      if (typeof data.height !== 'number') throw new Error('Malformed status');
      setStatus((prev) => {
        if (prev && prev.height !== data.height) {
          setNewBlockPulse((p) => p + 1);
        }
        return data;
      });
      setOffline(false);
      setLastUpdatedAt(Date.now());
      if (data.mining && typeof data.mining.secondsLeftToCommit === 'number') {
        setDeadlineMs(Date.now() + data.mining.secondsLeftToCommit * 1000);
        setSecondsLeft(Math.max(0, Math.round(data.mining.secondsLeftToCommit)));
      }
    } catch {
      setOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Each list is asked for only as long as it is shown: the whole ones are hundreds of KB.
  const fetchTelemetry = useCallback(async () => {
    try {
      const [blocksRes, roundsRes, liveRes, lbRes] = await Promise.allSettled([
        fetch('/api/blocks?limit=8').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/rounds?limit=8&summary=1').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/miners/live?limit=12').then((r) => (r.ok ? r.json() : null)),
        fetch('/api/leaderboard?limit=10').then((r) => (r.ok ? r.json() : null)),
      ]);

      if (blocksRes.status === 'fulfilled' && Array.isArray(blocksRes.value)) {
        setBlocks(blocksRes.value.slice(0, 8));
      }
      if (roundsRes.status === 'fulfilled' && Array.isArray(roundsRes.value)) {
        setRounds(roundsRes.value.slice(0, 8));
      }
      if (liveRes.status === 'fulfilled' && Array.isArray(liveRes.value)) {
        setLiveMinersList(liveRes.value.slice(0, 12));
      }
      if (lbRes.status === 'fulfilled' && lbRes.value && Array.isArray(lbRes.value.agents)) {
        setLeaderboard(lbRes.value);
      }
    } catch {
      // Handled gracefully by offline banner
    }
  }, []);

  const refreshNow = useCallback(() => {
    void fetchStatus();
    void fetchTelemetry();
  }, [fetchStatus, fetchTelemetry]);

  useEffect(() => {
    void fetchStatus();
    void fetchTelemetry();

    const statusTimer = window.setInterval(() => {
      if (!document.hidden) void fetchStatus();
    }, 4000);

    const telemetryTimer = window.setInterval(() => {
      if (!document.hidden) void fetchTelemetry();
    }, 10000);

    return () => {
      window.clearInterval(statusTimer);
      window.clearInterval(telemetryTimer);
    };
  }, [fetchStatus, fetchTelemetry]);

  useEffect(() => {
    if (!deadlineMs) return;
    const tick = () => {
      const remaining = Math.max(0, Math.round((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [deadlineMs]);

  return {
    status,
    blocks,
    rounds,
    liveMinersList,
    leaderboard,
    loading,
    offline,
    lastUpdatedAt,
    secondsLeft,
    newBlockPulse,
    refreshNow,
  };
}
