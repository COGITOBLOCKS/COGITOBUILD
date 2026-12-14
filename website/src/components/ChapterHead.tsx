import { useLayoutEffect, useRef } from 'react';
import { ScrollTrigger, useMotion } from '../motion/motion';
import { CHAPTERS } from './Navbar';

/** FNV-1a, 32 bits, as 8 hex digits: a short, stable stand-in for a block hash. */
function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * The page is built like the chain it describes: every chapter is a block that carries the seal
 * of the one before it. The seals are computed from the chapter names, so they never change
 * between visits and anyone can recompute them.
 */
const SEALS: Record<string, { prev: string; seal: string }> = (() => {
  const out: Record<string, { prev: string; seal: string }> = {};
  let prev = fnv('cogito, ergo sum');
  for (const c of CHAPTERS) {
    const seal = fnv(`${prev}:${c.n}:${c.label}`);
    out[c.n] = { prev, seal };
    prev = seal;
  }
  return out;
})();

const split = (h: string) => `${h.slice(0, 4)}·${h.slice(4)}`;

/** The running head of every chapter: block number, name, the link to the block before, an aside. */
export function ChapterHead({ n, name, aside }: { n: string; name: string; aside?: string }) {
  const s = SEALS[n];
  const ref = useRef<HTMLDivElement>(null);
  const { reduced, paused } = useMotion();

  // As a chapter arrives, its block links to the one above: the chain line draws down into the
  // mark, the mark flashes once, and the seal resolves digit by digit from noise to its value.
  // Without JavaScript, or with motion reduced, everything is simply already there.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || reduced || paused || !s) return;
    const out = el.querySelector<HTMLElement>('.seal .h');
    const target = split(s.seal);
    el.classList.add('chain-armed');
    let raf = 0;
    const st = ScrollTrigger.create({
      trigger: el,
      start: 'top 82%',
      once: true,
      onEnter: () => {
        el.classList.add('is-linked');
        if (!out) return;
        const t0 = performance.now();
        const hex = '0123456789abcdef';
        const tick = (now: number) => {
          const k = Math.min(1, (now - t0) / 720);
          const fixed = Math.floor(k * target.length);
          let txt = '';
          for (let i = 0; i < target.length; i++) {
            const c = target[i];
            txt += i < fixed || c === '·' ? c : hex[(Math.random() * 16) | 0];
          }
          out.textContent = txt;
          if (k < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
    });
    return () => {
      st.kill();
      cancelAnimationFrame(raf);
      el.classList.remove('chain-armed', 'is-linked');
      if (out) out.textContent = target;
    };
  }, [reduced, paused, s]);

  return (
    <div ref={ref} className="chapter-head" aria-hidden="true" data-chain>
      <span className="link-mark" />
      <span className="num">Block {n}</span>
      <span className="name">{name}</span>
      {s && (
        <span className="seal hidden md:inline" data-seal={s.seal}>
          <span className="fg-4">prev {split(s.prev)}</span> <span className="arrow">→</span> <span className="h">{split(s.seal)}</span>
        </span>
      )}
      {aside && <span className="aside hidden lg:inline">{aside}</span>}
    </div>
  );
}
