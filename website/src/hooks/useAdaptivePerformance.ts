import { useEffect, useState } from 'react';

interface NetworkInformationLike {
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export interface AdaptivePerformanceState {
  staticFallback: boolean;
  reason: string | null;
}

function evaluateEnvironment(): AdaptivePerformanceState {
  if (typeof window === 'undefined') {
    return { staticFallback: false, reason: null };
  }

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return { staticFallback: true, reason: 'Reduced motion preference' };
  }

  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    deviceMemory?: number;
  };

  const conn = nav.connection;
  if (conn?.saveData) {
    return { staticFallback: true, reason: 'Data Saver enabled' };
  }

  if (
    conn?.effectiveType === 'slow-2g' ||
    conn?.effectiveType === '2g' ||
    conn?.effectiveType === '3g'
  ) {
    return { staticFallback: true, reason: 'Slow network detected' };
  }

  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) {
    return { staticFallback: true, reason: 'Low-CPU device detected' };
  }

  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) {
    return { staticFallback: true, reason: 'Low-memory device detected' };
  }

  return { staticFallback: false, reason: null };
}

export function useAdaptivePerformance(): AdaptivePerformanceState {
  const [state, setState] = useState<AdaptivePerformanceState>(() =>
    evaluateEnvironment(),
  );

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const nav = navigator as Navigator & { connection?: NetworkInformationLike };

    const update = () => setState(evaluateEnvironment());
    media.addEventListener('change', update);
    nav.connection?.addEventListener?.('change', update);

    // Lightweight main-thread frame latency probe (~3 frames) to detect slow devices
    let cancelled = false;
    let slowFrames = 0;
    let checks = 0;
    let last = performance.now();

    const probe = (now: number) => {
      if (cancelled) return;
      const delta = now - last;
      last = now;
      checks += 1;
      if (delta > 85) slowFrames += 1;

      if (checks < 4) {
        requestAnimationFrame(probe);
      } else if (slowFrames >= 3) {
        setState({ staticFallback: true, reason: 'Slow device frame pacing' });
      }
    };

    const rafId = requestAnimationFrame(probe);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      media.removeEventListener('change', update);
      nav.connection?.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}
