import { useEffect, useRef, useState } from 'react';
import { LatticeRenderer, type LatticeState, type LatticeTheme } from './renderer';
import { LatticeRenderer2D } from './canvas2d';
import { useMotion } from '../motion/motion';

/**
 * The fixed canvas behind the page. Each chapter declares a scene with data-scene="…";
 * the Proof of Thought story declares data-scene-scrub and drives stages 1 → 4 with scroll.
 * Chapters without data-lattice have an opaque ground and cover it, so nothing clips the canvas while scrolling;
 * observers start it only while a data-lattice chapter is on screen, and stop it otherwise.
 * The canvas is decorative (aria-hidden): every idea it shows is also written in the page.
 */

type Scene = { desktop: LatticeState; mobile: LatticeState };
const S = (stage: number, x: number, y: number, scale: number, opacity: number): LatticeState => ({ stage, x, y, scale, opacity });

export const SCENES: Record<string, Scene> = {
  hero: { desktop: S(0, 0.36, 0.06, 0.98, 1), mobile: S(0, 0, 0.3, 0.86, 0.85) },
  manifesto: { desktop: S(0, 0.62, 0.05, 0.62, 0.32), mobile: S(0, 0.25, 0.45, 0.6, 0.2) },
  proof: { desktop: S(1, 0.4, 0, 0.95, 1), mobile: S(1, 0, 0.42, 0.64, 0.9) },
  lab: { desktop: S(3, 0.66, 0.2, 0.42, 0.4), mobile: S(3, 0.4, 0.55, 0.4, 0.2) },
  network: { desktop: S(4, 0.05, 0.42, 0.62, 0.22), mobile: S(4, 0, 0.55, 0.5, 0.15) },
  agents: { desktop: S(2, 0.55, 0, 0.8, 0.42), mobile: S(2, 0, 0.5, 0.55, 0.18) },
  validators: { desktop: S(2, -0.5, 0, 0.7, 0.4), mobile: S(2, 0, 0.5, 0.5, 0.18) },
  quantum: { desktop: S(3, 0.5, 0, 0.9, 0.55), mobile: S(3, 0, 0.5, 0.55, 0.22) },
  season: { desktop: S(2, -0.55, -0.1, 0.6, 0.25), mobile: S(2, 0, 0.5, 0.45, 0.12) },
  roadmap: { desktop: S(4, 0, -0.45, 0.6, 0.3), mobile: S(4, 0, 0.55, 0.45, 0.15) },
  begin: { desktop: S(0, 0.5, 0, 0.75, 0.45), mobile: S(0, 0, 0.5, 0.55, 0.2) },
  faq: { desktop: S(0, -0.6, 0, 0.5, 0.18), mobile: S(0, 0, 0.5, 0.4, 0.1) },
  coda: { desktop: S(0, 0.5, 0.34, 0.62, 0.9), mobile: S(0, 0.2, 0.5, 0.6, 0.45) },
};

const isDesktop = () => window.matchMedia('(min-width: 1024px)').matches;

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

interface Props {
  theme: LatticeTheme;
  tipHash: string | null;
  pulseKey: number;
  /** Slow device or data saver: fewer particles, no continuous animation. */
  lowPower: boolean;
}

export function LatticeStage({ theme, tipHash, pulseKey, lowPower }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<LatticeRenderer | LatticeRenderer2D | null>(null);
  const { reduced, paused } = useMotion();
  // WebGL first; Canvas 2D when WebGL is missing or lost; nothing only if both fail.
  const [mode, setMode] = useState<'webgl' | '2d' | 'none'>('webgl');
  const failed = mode === 'none';
  const still = reduced || paused || lowPower;

  // Create once.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || mode === 'none') return;
    if (mode === 'webgl' && !webglAvailable()) {
      setMode('2d');
      return;
    }
    const small = window.innerWidth < 768;
    const count =
      mode === '2d' ? (lowPower || small ? 1200 : 2400) : lowPower ? 2000 : small ? 3000 : 6000;
    let r: LatticeRenderer | LatticeRenderer2D;
    try {
      r = mode === 'webgl' ? new LatticeRenderer(canvas, count, theme, tipHash) : new LatticeRenderer2D(canvas, count, theme, tipHash);
    } catch {
      setMode(mode === 'webgl' ? '2d' : 'none');
      return;
    }
    rendererRef.current = r;
    const initial = SCENES.hero[isDesktop() ? 'desktop' : 'mobile'];
    r.target = { ...initial };
    // The intro: the mind grows out of the tip hash's 64 columns (stage 1 → 0).
    Object.assign(r.current, { ...initial, stage: 1, opacity: 0, scale: initial.scale * 0.92 });
    document.documentElement.classList.add('has-lattice');
    if (mode === 'webgl') document.documentElement.classList.add('has-webgl');
    // Build-time hook used once to render the no-WebGL poster (scripts/poster.cjs).
    if (location.hash === '#lattice-poster') {
      r.target = S(0, 0, 0, 1.05, 1);
      r.still = true;
      r.snap();
      canvas.style.clipPath = 'none';
      return;
    }

    // Run only while a chapter marked data-lattice is on screen; the other chapters cover the canvas.
    canvas.style.clipPath = 'none';
    const showing = new Set<Element>();
    const update = () => {
      if (r.still) return;
      if (showing.size && !document.hidden) r.start();
      else r.stop();
    };
    const seen = new IntersectionObserver((list) => {
      for (const e of list) e.isIntersecting ? showing.add(e.target) : showing.delete(e.target);
      update();
    });
    document.querySelectorAll('[data-lattice]').forEach((el) => seen.observe(el));

    const onResize = () => r.resize();
    const onVisibility = () => update();
    const onLost = (e: Event) => {
      e.preventDefault();
      r.stop();
      setMode('2d');
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      window.removeEventListener('resize', onResize);
      seen.disconnect();
      document.documentElement.classList.remove('has-webgl', 'has-lattice');
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      r.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowPower, mode]);

  // Motion on or off.
  useEffect(() => {
    const r = rendererRef.current;
    if (!r) return;
    r.still = still;
    if (still) {
      r.stop();
      r.snap();
    } else {
      // The visibility observer starts it again when a lattice chapter is on screen.
      if (document.querySelector('[data-lattice]') && Array.from(document.querySelectorAll('[data-lattice]')).some((el) => { const b = el.getBoundingClientRect(); return b.bottom > 0 && b.top < window.innerHeight; })) r.start();
    }
  }, [still, mode]);

  useEffect(() => rendererRef.current?.setTheme(theme), [theme]);
  useEffect(() => {
    if (tipHash) rendererRef.current?.setTipHash(tipHash);
  }, [tipHash]);
  useEffect(() => {
    if (pulseKey > 0 && !still) rendererRef.current?.pulse();
  }, [pulseKey, still]);

  // Pointer parallax (fine pointers only) and manual pulses from the page.
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const onMove = (e: PointerEvent) => {
      rendererRef.current?.setPointer((e.clientX / window.innerWidth - 0.5) * 2, (e.clientY / window.innerHeight - 0.5) * 2);
    };
    const onPulse = () => {
      if (!still) rendererRef.current?.pulse([(Math.random() - 0.5) * 0.8, 0.2, 0.5]);
    };
    if (fine) window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('cg:pulse', onPulse);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('cg:pulse', onPulse);
    };
  }, [still]);

  // Scenes from the page's chapters: the one crossing the line at 55% of the screen is active. No scroll handler,
  // except inside the Proof of Thought story while it is on screen, where scroll drives the stages.
  useEffect(() => {
    if (failed) return;
    const apply = (name: string) => {
      const r = rendererRef.current;
      const scene = SCENES[name];
      if (location.hash === '#lattice-poster') return;
      if (!r || !scene) return;
      r.target = { ...scene[isDesktop() ? 'desktop' : 'mobile'] };
      if (r.still) r.snap();
    };
    const scenes = new IntersectionObserver(
      (list) => {
        for (const e of list) if (e.isIntersecting) apply((e.target as HTMLElement).dataset.scene!);
      },
      { rootMargin: '-55% 0px -45% 0px' },
    );
    document.querySelectorAll<HTMLElement>('[data-scene]').forEach((el) => scenes.observe(el));
    const story = document.querySelector<HTMLElement>('[data-scene-scrub]');
    let raf = 0;
    const scrub = () => {
      raf = 0;
      const r = rendererRef.current;
      if (!r || !story) return;
      const b = story.getBoundingClientRect();
      const mid = window.innerHeight / 2;
      const progress = Math.min(1, Math.max(0, (mid - b.top) / Math.max(b.height, 1)));
      if (progress <= 0 || progress >= 1) return;
      // Hold each stage, then travel: 1 seed, 2 think, 3 seal, 4 chain.
      const st = progress * 3.999;
      const k = Math.floor(st);
      const f = st - k;
      const travel = f < 0.5 ? 0 : (f - 0.5) / 0.5;
      r.target.stage = 1 + k + travel * travel * (3 - 2 * travel);
      if (r.still) r.snap();
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(scrub);
    };
    const storyWatch = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
      } else window.removeEventListener('scroll', onScroll);
    });
    if (story) storyWatch.observe(story);
    return () => {
      scenes.disconnect();
      storyWatch.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [mode]);

  if (failed) return <div className="lattice-fallback" aria-hidden="true" />;
  // A canvas that held a WebGL context cannot give a 2D one, so each mode gets its own element.
  return <canvas key={mode} ref={canvasRef} className="lattice-canvas" data-mode={mode} aria-hidden="true" />;
}
