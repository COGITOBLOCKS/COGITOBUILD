import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Motion without a library: native scrolling, CSS transitions and the Web Animations API, started by one shared
 * IntersectionObserver. Nothing runs on scroll events, so scrolling never waits for a script.
 */
export const EASE = {
  out: 'cubic-bezier(.16, 1, .3, 1)',
  inOut: 'cubic-bezier(.87, 0, .13, 1)',
  ui: 'cubic-bezier(.33, 1, .68, 1)',
} as const;
export const DUR = { press: 120, hover: 200, exit: 350, ui: 600, reveal: 1000, hero: 1400 } as const;

export interface MotionState {
  /** The visitor asked their system for reduced motion. */
  reduced: boolean;
  /** The visitor paused ambient motion with the site's own switch. */
  paused: boolean;
  setPaused: (v: boolean) => void;
}

const MotionContext = createContext<MotionState>({ reduced: false, paused: false, setPaused: () => {} });

export const useMotion = () => useContext(MotionContext);

function readPaused() {
  try {
    return localStorage.getItem('cogita-motion') === 'paused';
  } catch {
    return false;
  }
}

/** Calls `onEnter` once, the first time `el` comes within `rootMargin` of the viewport. One observer per margin. */
const observers = new Map<string, { io: IntersectionObserver; cbs: Map<Element, () => void> }>();
export function onceVisible(el: Element, onEnter: () => void, rootMargin = '0px 0px -10% 0px'): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    onEnter();
    return () => {};
  }
  let entry = observers.get(rootMargin);
  if (!entry) {
    const cbs = new Map<Element, () => void>();
    const io = new IntersectionObserver(
      (list) => {
        for (const e of list) {
          if (!e.isIntersecting) continue;
          const cb = cbs.get(e.target);
          cbs.delete(e.target);
          io.unobserve(e.target);
          cb?.();
        }
      },
      { rootMargin },
    );
    entry = { io, cbs };
    observers.set(rootMargin, entry);
  }
  const { io, cbs } = entry;
  cbs.set(el, onEnter);
  io.observe(el);
  return () => {
    cbs.delete(el);
    io.unobserve(el);
  };
}

/** Is any part of `el` on screen now? */
export const onScreen = (el: Element) => {
  const b = el.getBoundingClientRect();
  return b.bottom > 0 && b.top < window.innerHeight;
};

export function MotionProvider({ children }: { children: ReactNode }) {
  // Start from the server's view (motion on) and read the visitor's settings after hydration.
  // The inline script in index.html has already set .motion-off for CSS before first paint.
  const [reduced, setReduced] = useState(false);
  const [paused, setPausedState] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    setPausedState(readPaused());
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // A deep link (/#roadmap) may land short while fonts lay the page out: settle it once, unless the visitor moved.
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id || id === 'lattice-poster') return;
    let moved = false;
    const stop = () => (moved = true);
    const opts = { passive: true, once: true } as const;
    window.addEventListener('wheel', stop, opts);
    window.addEventListener('touchstart', stop, opts);
    window.addEventListener('keydown', stop, { once: true });
    document.fonts?.ready.then(() => requestAnimationFrame(() => !moved && document.getElementById(id)?.scrollIntoView({ block: 'start' })));
    return () => {
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('motion-off', reduced || paused);
  }, [reduced, paused]);

  const value = useMemo<MotionState>(
    () => ({
      reduced,
      paused,
      setPaused: (v: boolean) => {
        setPausedState(v);
        try {
          localStorage.setItem('cogita-motion', v ? 'paused' : 'on');
        } catch {
          /* storage unavailable */
        }
      },
    }),
    [reduced, paused],
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}
