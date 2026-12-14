import { buildGeometry, seedFromHash, type LatticeGeometry } from './geometry';
import type { LatticeState, LatticeTheme } from './renderer';

/**
 * The same Thought Lattice drawn with Canvas 2D, for browsers and devices without WebGL.
 * It runs the WebGL shader's maths on the CPU for a smaller set of particles and draws each
 * one as a square, batched by colour and strength so a frame costs a few dozen state changes.
 * Public surface matches LatticeRenderer, so LatticeStage drives both the same way.
 */

const PAL: Record<LatticeTheme, string[]> = {
  dark: ['rgb(168,173,184)', 'rgb(237,237,240)', 'rgb(255,41,112)', 'rgb(115,120,128)'],
  light: ['rgb(77,82,92)', 'rgb(10,13,15)', 'rgb(209,18,79)', 'rgb(140,145,153)'],
};
const LEVELS = 6;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const fract = (x: number) => x - Math.floor(x);

export class LatticeRenderer2D {
  private ctx: CanvasRenderingContext2D;
  private geo: LatticeGeometry;
  private raf = 0;
  private running = false;
  private last = 0;
  private t = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private pointer = { x: 0, y: 0, sx: 0, sy: 0, on: 0, moved: -1e9 };
  private pulseAge = 1;
  private pulseOrigin: [number, number, number] = [0, 0, 0];
  private spin = 0;
  private theme: LatticeTheme;
  /** Per bucket (colour × strength): x, y, size triples. */
  private buckets: Float32Array[] = [];
  private fill: number[] = [];
  readonly current: LatticeState = { stage: 0, x: 0, y: 0, scale: 1, opacity: 0 };
  target: LatticeState = { stage: 0, x: 0, y: 0, scale: 1, opacity: 1 };
  still = false;

  constructor(private canvas: HTMLCanvasElement, count: number, theme: LatticeTheme, tipHash?: string | null) {
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('2d');
    this.ctx = ctx;
    this.theme = theme;
    this.geo = buildGeometry(count, tipHash);
    for (let i = 0; i < 4 * LEVELS; i++) {
      this.buckets.push(new Float32Array(count * 3));
      this.fill.push(0);
    }
    this.resize();
  }

  setTipHash(hash: string) {
    this.geo.targets[1] = seedFromHash(this.geo.count, hash);
    if (!this.running) this.draw();
  }

  setTheme(theme: LatticeTheme) {
    this.theme = theme;
    if (!this.running) this.draw();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    // Canvas 2D fills cost grows with pixels; one device pixel per CSS pixel keeps it light.
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    if (!this.running) this.draw();
  }

  setPointer(nx: number, ny: number) {
    this.pointer.x = nx;
    this.pointer.y = ny;
    this.pointer.moved = performance.now();
  }

  pulse(origin?: [number, number, number]) {
    this.pulseOrigin = origin ?? [0, 0.1, 0.4];
    this.pulseAge = 0;
    if (!this.running && !this.still) this.start();
  }

  snap() {
    Object.assign(this.current, this.target);
    this.draw();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.step(dt);
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  get isRunning() {
    return this.running;
  }

  private step(dt: number) {
    const c = this.current;
    const t = this.target;
    const k = 1 - Math.exp(-dt * 3.2);
    c.stage += (t.stage - c.stage) * (1 - Math.exp(-dt * 4.2));
    c.x += (t.x - c.x) * k;
    c.y += (t.y - c.y) * k;
    c.scale += (t.scale - c.scale) * k;
    c.opacity += (t.opacity - c.opacity) * (1 - Math.exp(-dt * 2.4));
    if (!this.still) {
      this.t += dt;
      this.spin += dt * 0.07;
      this.pulseAge = Math.min(1, this.pulseAge + dt * 0.55);
    }
    const p = this.pointer;
    p.sx += (p.x - p.sx) * (1 - Math.exp(-dt * 2.5));
    p.sy += (p.y - p.sy) * (1 - Math.exp(-dt * 2.5));
    const want = !this.still && performance.now() - p.moved < 1400 ? 1 : 0;
    p.on += (want - p.on) * (1 - Math.exp(-dt * 3));
  }

  draw() {
    const { ctx, current: c, geo } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    if (c.opacity < 0.005) return;

    const stage = Math.max(0, Math.min(4, c.stage));
    const k = Math.floor(stage);
    const f = stage - k;
    const A = geo.targets[k];
    const B = geo.targets[Math.min(k + 1, 4)];
    const attrs = geo.attrs;
    const aspect = this.width / this.height;
    const fx = aspect >= 1 ? 1 / aspect : 1;
    const fy = aspect >= 1 ? 1 : aspect;
    const yaw = (c.stage < 1 ? this.spin * 2.2 : this.spin) + this.pointer.sx * 0.35 - 0.35;
    const pitch = 0.18 + this.pointer.sy * 0.18 - (c.stage > 0.5 && c.stage < 1.5 ? 0.15 : 0);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
    const pix = this.dpr * Math.max(2.4, Math.min(3.8, this.width / 460));
    const r = this.pulseAge * 2.4;
    const fade = 1 - smooth(0.55, 1, this.pulseAge);
    const [ox, oy, oz] = this.pulseOrigin;
    const time = this.t;
    const ptrX = this.pointer.sx, ptrY = -this.pointer.sy, ptrOn = this.pointer.on;
    this.fill.fill(0);

    for (let i = 0; i < geo.count; i++) {
      const i3 = i * 3;
      const i4 = i * 4;
      const st = attrs[i4] * 0.45;
      const p = smooth(st, st + 0.55, f);
      const arc = Math.sin(p * Math.PI);
      const w = attrs[i4 + 3];
      let x = A[i3] + (B[i3] - A[i3]) * p + arc * (fract(w * 13.7) - 0.5) * 0.55;
      let y = A[i3 + 1] + (B[i3 + 1] - A[i3 + 1]) * p + arc * (fract(w * 31.3) - 0.5) * 0.55;
      let z = A[i3 + 2] + (B[i3 + 2] - A[i3 + 2]) * p + arc * (fract(w * 57.1) - 0.5) * 0.55;
      const ph = w * 6.2831;
      x += 0.011 * Math.sin(time * 0.55 + ph);
      y += 0.011 * Math.cos(time * 0.47 + ph * 1.3);
      z += 0.011 * Math.sin(time * 0.61 + ph * 0.7);

      const dx = x - ox, dy = y - oy, dz = z - oz;
      const dd = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
      const wave = fade > 0 ? Math.exp(-(dd * 7) * (dd * 7)) * fade : 0;

      // q = Rx(pitch) * Ry(yaw) * (pos * scale)
      const px = x * c.scale, py = y * c.scale, pz = z * c.scale;
      const rx = cy * px + sy * pz;
      const rz0 = -sy * px + cy * pz;
      const qy = cx * py - sx * rz0;
      const qz = sx * py + cx * rz0;
      const depth = 3.4 - qz;
      const persp = 2.6 / depth;
      let X = rx * persp * fx + c.x;
      let Y = qy * persp * fy + c.y;
      // The pointer probe, as in the WebGL shader.
      let near = 0;
      if (ptrOn > 0.01) {
        const vx = (X - ptrX) * aspect, vy = Y - ptrY;
        const d2 = vx * vx + vy * vy;
        near = ptrOn * Math.exp(-d2 * 16);
        const inv = (near * 0.06) / (Math.sqrt(d2) + 1e-4);
        X += (vx * inv) / aspect;
        Y += vy * inv;
      }
      if (X < -1.05 || X > 1.05 || Y < -1.05 || Y > 1.05) continue;

      const cls = attrs[i4 + 2];
      const fog = smooth(4.6, 2.2, depth);
      let alpha = (0.38 + 0.62 * fog) * (cls < 0.5 ? 0.78 : 1) + wave * 0.6 + near * 0.45;
      if (this.theme === 'light') alpha *= 0.9;
      const lvl = Math.min(LEVELS - 1, Math.max(0, Math.round(alpha * (LEVELS - 1))));
      const col = wave > 0.5 ? 2 : cls < 0.5 ? 0 : cls < 1.5 ? 1 : cls < 2.5 ? 2 : 3;
      const bi = col * LEVELS + lvl;
      const b = this.buckets[bi];
      const n = this.fill[bi];
      // The shader's soft disc reads as about 0.6 of its point size; a square of that side matches it.
      b[n * 3] = ((X + 1) / 2) * W;
      b[n * 3 + 1] = ((1 - Y) / 2) * H;
      b[n * 3 + 2] = Math.max(1, pix * attrs[i4 + 1] * persp * (1.35 + wave * 1.6 + near * 0.8) * 0.6);
      this.fill[bi] = n + 1;
    }

    ctx.globalCompositeOperation = this.theme === 'dark' ? 'lighter' : 'source-over';
    const pal = PAL[this.theme];
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = pal[col];
      for (let lvl = 0; lvl < LEVELS; lvl++) {
        const bi = col * LEVELS + lvl;
        const n = this.fill[bi];
        if (!n) continue;
        ctx.globalAlpha = Math.min(1, ((lvl + 0.5) / LEVELS) * c.opacity * 0.85);
        const b = this.buckets[bi];
        for (let j = 0; j < n; j++) {
          const s = b[j * 3 + 2];
          ctx.fillRect(b[j * 3] - s / 2, b[j * 3 + 1] - s / 2, s, s);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  dispose() {
    this.stop();
  }
}
