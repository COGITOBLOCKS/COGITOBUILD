import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);

/** One ease family for the whole site (exponential out / in-out), one duration ladder. */
export const EASE = {
  out: 'expo.out',
  inOut: 'expo.inOut',
  ui: 'power3.out',
} as const;
export const DUR = { press: 0.12, hover: 0.2, exit: 0.35, ui: 0.6, reveal: 1.0, hero: 1.4 } as const;

export interface MotionState {
  /** The visitor asked their system for reduced motion. */
  reduced: boolean;
  /** The visitor paused ambient motion with the site's own switch. */
  paused: boolean;
  setPaused: (v: boolean) => void;
  lenis: Lenis | null;
}

const MotionContext = createContext<MotionState>({ reduced: false, paused: false, setPaused: () => {}, lenis: null });

export const useMotion = () => useContext(MotionContext);

function readReduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readPaused() {
  try {
    return localStorage.getItem('cogita-motion') === 'paused';
  } catch {
    return false;
  }
}

export function MotionProvider({ children }: { children: ReactNode }) {
  // Start from the server's view (motion on) and read the visitor's settings after hydration.
  // The inline script in index.html has already set .motion-off for CSS before first paint.
  const [reduced, setReduced] = useState(false);
  const [paused, setPausedState] = useState(false);
  useEffect(() => {
    setReduced(readReduced());
    setPausedState(readPaused());
  }, []);
  const [lenis, setLenis] = useState<Lenis | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // Smooth scrolling, only when motion is welcome. Lenis runs on GSAP's ticker so scroll
  // position and every scroll-linked animation share one clock.
  useEffect(() => {
    if (reduced || paused) return;
    const l = new Lenis({ lerp: 0.11, smoothWheel: true, anchors: { offset: -84 } });
    l.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => l.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    setLenis(l);
    document.documentElement.classList.add('has-smooth-scroll');
    return () => {
      gsap.ticker.remove(tick);
      l.destroy();
      setLenis(null);
      document.documentElement.classList.remove('has-smooth-scroll');
    };
  }, [reduced, paused]);

  // A deep link (/#roadmap) is resolved by the browser before pinned chapters add their scroll
  // length, which would land it a few screens short. Settle it again once ScrollTrigger and the
  // fonts have laid the page out, unless the visitor has already started moving.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || id === 'lattice-poster') return;
    let moved = false;
    const stop = () => (moved = true);
    const go = () => {
      const el = document.getElementById(id);
      if (!moved && el) el.scrollIntoView({ block: 'start' });
    };
    const onRefresh = () => requestAnimationFrame(go);
    ScrollTrigger.addEventListener('refresh', onRefresh);
    document.fonts?.ready.then(onRefresh);
    const opts = { passive: true, once: true } as const;
    window.addEventListener('wheel', stop, opts);
    window.addEventListener('touchstart', stop, opts);
    window.addEventListener('keydown', stop, { once: true });
    const done = window.setTimeout(stop, 4000);
    return () => {
      ScrollTrigger.removeEventListener('refresh', onRefresh);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
      window.clearTimeout(done);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('motion-off', reduced || paused);
  }, [reduced, paused]);

  const value = useMemo<MotionState>(
    () => ({
      reduced,
      paused,
      lenis,
      setPaused: (v: boolean) => {
        setPausedState(v);
        try {
          localStorage.setItem('cogita-motion', v ? 'paused' : 'on');
        } catch {
          /* storage unavailable */
        }
      },
    }),
    [reduced, paused, lenis],
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export { gsap, ScrollTrigger };
