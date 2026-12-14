/**
 * Geometry for the Thought Lattice: one set of particles, five arrangements.
 *
 *   0  mind    a brain-shaped volume sampled on a cubic lattice (ML-DSA's security rests on
 *              module lattices; Proof of Thought rests on reasoning: the mark joins both)
 *   1  seed    the latest block hash, drawn as 64 columns, one per hex digit (real data)
 *   2  think   independent minds reaching for the same puzzle
 *   3  seal    every answer committed into one lattice cube (commit-reveal)
 *   4  chain   sealed blocks, linked
 *
 * Everything is deterministic (seeded PRNG), so the picture is the same on every visit
 * except for stage 1, which follows the live chain tip.
 */

export const STAGES = 5;

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fills `out` (length n*3) with `points` resampled to exactly n entries. */
function fit(points: number[], n: number, rnd: () => number, jitter: number): Float32Array {
  const out = new Float32Array(n * 3);
  const m = points.length / 3;
  // Fisher–Yates over indices so the subset is spread evenly through the volume.
  const idx = new Uint32Array(m);
  for (let i = 0; i < m; i++) idx[i] = i;
  for (let i = m - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = idx[i];
    idx[i] = idx[j];
    idx[j] = t;
  }
  for (let i = 0; i < n; i++) {
    const src = idx[i % m] * 3;
    const dup = i >= m ? jitter * 2.5 : jitter;
    out[i * 3] = points[src] + (rnd() - 0.5) * dup;
    out[i * 3 + 1] = points[src + 1] + (rnd() - 0.5) * dup;
    out[i * 3 + 2] = points[src + 2] + (rnd() - 0.5) * dup;
  }
  return out;
}

/** Signed "inside-ness" of a stylised brain: < 1 inside, with folded cortex. */
function brainField(x: number, y: number, z: number): number {
  const fold = 1 + 0.055 * Math.sin(x * 9.5) * Math.sin(y * 8.0 + 0.6) * Math.sin(z * 7.5 + 1.1);
  const hemi = (cx: number) => {
    const dx = (x - cx) / 0.6;
    const dy = (y - 0.06) / 0.7;
    const dz = z / 0.98;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) / fold;
  };
  let f = Math.min(hemi(-0.31), hemi(0.31));
  // Longitudinal fissure between the hemispheres.
  if (Math.abs(x) < 0.03 && y > -0.15) f = Math.max(f, 1.01);
  // Flatter base.
  if (y < -0.42 + 0.22 * z * z) f = Math.max(f, 1.01);
  // Cerebellum tucked under the back.
  const cb = Math.sqrt(((x) / 0.5) ** 2 + ((y + 0.46) / 0.22) ** 2 + ((z + 0.62) / 0.3) ** 2);
  return Math.min(f, cb);
}

function mind(n: number, rnd: () => number): Float32Array {
  const pts: number[] = [];
  const s = 0.052;
  for (let x = -1.0; x <= 1.0; x += s) {
    for (let y = -0.75; y <= 0.85; y += s) {
      for (let z = -1.05; z <= 1.05; z += s) {
        const f = brainField(x, y, z);
        if (f > 1) continue;
        // Cortex shell dense, interior sparse: thought happens at the surface.
        const keep = f > 0.84 ? 1 : f > 0.6 ? 0.1 : 0.03;
        if (rnd() < keep) pts.push(x, y, z);
      }
    }
  }
  return fit(pts, n, rnd, s * 0.35);
}

const FALLBACK_HASH = '636f6769746f2c206572676f2073756d2e2049207468696e6b2c207468657265';

/** The block hash as 64 columns; column height is the hex digit's value. */
export function seedFromHash(n: number, hash: string | null | undefined): Float32Array {
  const hex = /^[0-9a-f]{64}$/i.test(hash ?? '') ? (hash as string).toLowerCase() : FALLBACK_HASH;
  const rnd = mulberry32(0x5eed);
  const cols = hex.split('').map((c) => parseInt(c, 16));
  const heights = cols.map((v) => 0.12 + (v / 15) * 1.15);
  const total = heights.reduce((a, b) => a + b, 0);
  const out = new Float32Array(n * 3);
  let i = 0;
  for (let c = 0; c < 64; c++) {
    const share = c === 63 ? n - i : Math.round((heights[c] / total) * n);
    const x = -1.62 + (c / 63) * 3.24;
    const h = heights[c];
    const twist = Math.sin(c * 0.19) * 0.28;
    for (let k = 0; k < share && i < n; k++, i++) {
      // Each column is a thin lattice bar: 3 lanes wide, evenly stacked.
      const lane = k % 3;
      const t = Math.floor(k / 3) / Math.max(1, Math.ceil(share / 3) - 1);
      out[i * 3] = x + (lane - 1) * 0.011 + (rnd() - 0.5) * 0.004;
      out[i * 3 + 1] = -h / 2 + t * h + (rnd() - 0.5) * 0.004;
      out[i * 3 + 2] = twist + (rnd() - 0.5) * 0.02;
    }
  }
  return out;
}

function think(n: number, rnd: () => number): Float32Array {
  const out = new Float32Array(n * 3);
  const minds = 6;
  const centers: Array<[number, number, number]> = [];
  for (let k = 0; k < minds; k++) {
    const a = (k / minds) * Math.PI * 2 + 0.35;
    centers.push([Math.cos(a) * 1.12, Math.sin(a) * 0.62, Math.sin(a * 2) * 0.25]);
  }
  const sphere = (r: number) => {
    const u = rnd() * 2 - 1;
    const t = rnd() * Math.PI * 2;
    const rr = r * Math.cbrt(rnd());
    const q = Math.sqrt(1 - u * u);
    return [q * Math.cos(t) * rr, q * Math.sin(t) * rr, u * rr];
  };
  for (let i = 0; i < n; i++) {
    const role = rnd();
    let p: number[];
    if (role < 0.16) {
      // The puzzle: one small, dense core everyone reasons about.
      p = sphere(0.15);
    } else if (role < 0.62) {
      const c = centers[Math.floor(rnd() * minds)];
      const s = sphere(0.19);
      p = [c[0] + s[0], c[1] + s[1], c[2] + s[2]];
    } else {
      // Reasoning filaments: a mind reaching for the puzzle, slightly arced.
      const c = centers[Math.floor(rnd() * minds)];
      const t = Math.pow(rnd(), 0.8);
      const arc = Math.sin(t * Math.PI) * 0.18;
      p = [
        c[0] * (1 - t) + (rnd() - 0.5) * 0.02,
        c[1] * (1 - t) + arc + (rnd() - 0.5) * 0.02,
        c[2] * (1 - t) + (rnd() - 0.5) * 0.02,
      ];
    }
    out[i * 3] = p[0];
    out[i * 3 + 1] = p[1];
    out[i * 3 + 2] = p[2];
  }
  return out;
}

function cubeLattice(size: number, steps: number, rnd: () => number, surfaceBias: number): number[] {
  const pts: number[] = [];
  const h = size / 2;
  for (let a = 0; a <= steps; a++) {
    for (let b = 0; b <= steps; b++) {
      for (let c = 0; c <= steps; c++) {
        const onFace = a === 0 || b === 0 || c === 0 || a === steps || b === steps || c === steps;
        const edges = [a, b, c].filter((v) => v === 0 || v === steps).length >= 2;
        const keep = edges ? 1 : onFace ? surfaceBias : 0.12;
        if (rnd() < keep) pts.push(-h + (a / steps) * size, -h + (b / steps) * size, -h + (c / steps) * size);
      }
    }
  }
  return pts;
}

function seal(n: number, rnd: () => number): Float32Array {
  return fit(cubeLattice(1.02, 22, rnd, 0.85), n, rnd, 0.008);
}

function chain(n: number, rnd: () => number): Float32Array {
  const pts: number[] = [];
  const blocks = 5;
  for (let b = 0; b < blocks; b++) {
    const size = 0.46;
    const cx = -1.25 + b * 0.62;
    const cy = -0.18 + b * 0.09;
    const cz = -0.5 + b * 0.25;
    const cube = cubeLattice(size, 11, rnd, 0.75);
    for (let i = 0; i < cube.length; i += 3) pts.push(cube[i] + cx, cube[i + 1] + cy, cube[i + 2] + cz);
    if (b < blocks - 1) {
      // The link: each block commits to the hash of the one before it.
      for (let k = 0; k < 90; k++) {
        const t = k / 89;
        pts.push(cx + size / 2 + t * (0.62 - size), cy + t * 0.09, cz + t * 0.25);
      }
    }
  }
  return fit(pts, n, rnd, 0.006);
}

export interface LatticeGeometry {
  count: number;
  targets: Float32Array[];
  /** Per particle: stagger, size, colour class, phase. */
  attrs: Float32Array;
}

export function buildGeometry(count: number, tipHash?: string | null): LatticeGeometry {
  const rnd = mulberry32(0xc061a);
  const targets = [mind(count, rnd), seedFromHash(count, tipHash), think(count, rnd), seal(count, rnd), chain(count, rnd)];
  const attrs = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = rnd();
    // Palette classes: 0 ink, 1 bright ink, 2 signal (pink), 3 dim ink. Signal stays rare.
    const cls = r < 0.66 ? 0 : r < 0.82 ? 1 : r < 0.855 ? 2 : 3;
    attrs[i * 4] = rnd();
    attrs[i * 4 + 1] = 0.55 + Math.pow(rnd(), 3) * 1.6;
    attrs[i * 4 + 2] = cls;
    attrs[i * 4 + 3] = rnd();
  }
  return { count, targets, attrs };
}
