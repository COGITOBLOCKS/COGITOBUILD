import { useEffect, useRef, useState } from 'react';
import { LatticeRenderer, type LatticeState, type LatticeTheme } from './renderer';
import { LatticeRenderer2D } from './canvas2d';
import { ScrollTrigger, useMotion } from '../motion/motion';

/**
 * The fixed canvas behind the page. Each chapter declares a scene with data-scene="…";
 * the Proof of Thought story declares data-scene-scrub and drives stages 1 → 4 with scroll.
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
      mode === '2d' ? (lowPower || small ? 1600 : 3200) : lowPower ? 2600 : small ? 4600 : 9000;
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

    // The canvas belongs to the chapters marked data-lattice and ends where they end.
    let clipRaf = 0;
    const clip = () => {
      clipRaf = 0;
      const vh = window.innerHeight;
      let top = vh;
      let bottom = 0;
      document.querySelectorAll<HTMLElement>('[data-lattice]').forEach((el) => {
        const b = el.getBoundingClientRect();
        if (b.bottom <= 0 || b.top >= vh) return;
        top = Math.min(top, Math.max(0, b.top));
        bottom = Math.max(bottom, Math.min(vh, b.bottom));
      });
      const visible = bottom > top;
      canvas.style.clipPath = visible ? `inset(${top.toFixed(1)}px 0 ${(vh - bottom).toFixed(1)}px 0)` : 'inset(0 0 100% 0)';
      if (r.still) return;
      if (visible && !document.hidden) r.start();
      else r.stop();
    };
    const queueClip = () => {
      if (!clipRaf) clipRaf = requestAnimationFrame(clip);
    };
    clip();

    const onResize = () => {
      r.resize();
      queueClip();
    };
    const onVisibility = () => {
      if (document.hidden) r.stop();
      else queueClip();
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      r.stop();
      setMode('2d');
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', queueClip, { passive: true });
    const ro = new ResizeObserver(queueClip);
    ro.observe(document.body);
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onLost);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', queueClip);
      ro.disconnect();
      cancelAnimationFrame(clipRaf);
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
      r.start();
      window.dispatchEvent(new Event('scroll')); // re-evaluate visibility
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

  // Scenes from the page's chapters.
  useEffect(() => {
    if (failed) return;
    const triggers: ScrollTrigger[] = [];
    const apply = (name: string) => {
      const r = rendererRef.current;
      const scene = SCENES[name];
      if (location.hash === '#lattice-poster') return;
      if (!r || !scene) return;
      const next = scene[isDesktop() ? 'desktop' : 'mobile'];
      // Keep the scrubbed stage while inside the story.
      r.target = { ...next };
      if (r.still) r.snap();
    };
    // Let the DOM settle (sections mount in one pass, fonts may shift layout).
    const id = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>('[data-scene]').forEach((el) => {
        const name = el.dataset.scene!;
        triggers.push(
          ScrollTrigger.create({
            trigger: el,
            start: 'top 55%',
            end: 'bottom 55%',
            onToggle: (self) => self.isActive && apply(name),
          }),
        );
      });
      const story = document.querySelector<HTMLElement>('[data-scene-scrub]');
      if (story) {
        triggers.push(
          ScrollTrigger.create({
            trigger: story,
            start: 'top 50%',
            end: 'bottom 50%',
            onUpdate: (self) => {
              const r = rendererRef.current;
              if (!r) return;
              // Hold each stage, then travel: 1 seed, 2 think, 3 seal, 4 chain.
              const s = self.progress * 3.999;
              const k = Math.floor(s);
              const f = s - k;
              const travel = f < 0.5 ? 0 : (f - 0.5) / 0.5;
              r.target.stage = 1 + k + travel * travel * (3 - 2 * travel);
              if (r.still) r.snap();
            },
          }),
        );
      }
      ScrollTrigger.refresh();
    }, 60);
    return () => {
      window.clearTimeout(id);
      triggers.forEach((t) => t.kill());
    };
  }, [mode]);

  if (failed) return <div className="lattice-fallback" aria-hidden="true" />;
  // A canvas that held a WebGL context cannot give a 2D one, so each mode gets its own element.
  return <canvas key={mode} ref={canvasRef} className="lattice-canvas" data-mode={mode} aria-hidden="true" />;
}
