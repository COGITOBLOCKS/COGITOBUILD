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
  return (
    <div className="chapter-head" aria-hidden="true" data-chain>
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
