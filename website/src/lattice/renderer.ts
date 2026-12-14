import { buildGeometry, seedFromHash, type LatticeGeometry } from './geometry';

/**
 * A small WebGL 1 renderer for the Thought Lattice. One draw call, one shader, no library.
 * The shader morphs every particle between two of the five arrangements; JavaScript only
 * eases a handful of uniforms toward targets set by the page's scroll position.
 */

const VERT = `
precision highp float;
attribute vec3 aT0; attribute vec3 aT1; attribute vec3 aT2; attribute vec3 aT3; attribute vec3 aT4;
attribute vec4 aA; // stagger, size, colour class, phase
uniform float uStage; uniform float uTime; uniform float uPixel; uniform float uScale; uniform float uAspect;
uniform vec2 uOffset; uniform mat3 uRot; uniform vec3 uPulseOrigin; uniform float uPulseAge;
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; uniform float uLight;
uniform vec2 uPtr; uniform float uPtrOn;
varying vec3 vColor; varying float vAlpha;

vec3 pick(float i) {
  if (i < 0.5) return aT0;
  if (i < 1.5) return aT1;
  if (i < 2.5) return aT2;
  if (i < 3.5) return aT3;
  return aT4;
}

void main() {
  float k = floor(uStage);
  float f = uStage - k;
  float st = aA.x * 0.45;
  float p = smoothstep(st, st + 0.55, f);
  vec3 a = pick(k);
  vec3 b = pick(min(k + 1.0, 4.0));
  vec3 pos = mix(a, b, p);
  // Particles travel on arcs, not straight lines.
  float arc = sin(p * 3.14159);
  pos += arc * (vec3(fract(aA.w * 13.7), fract(aA.w * 31.3), fract(aA.w * 57.1)) - 0.5) * 0.55;
  // Breathing drift.
  float ph = aA.w * 6.2831;
  pos += 0.011 * vec3(sin(uTime * 0.55 + ph), cos(uTime * 0.47 + ph * 1.3), sin(uTime * 0.61 + ph * 0.7));

  // A thought travelling through the lattice: a spherical wavefront from the pulse origin.
  float r = uPulseAge * 2.4;
  float d = distance(pos, uPulseOrigin);
  float wave = exp(-pow((d - r) * 7.0, 2.0)) * (1.0 - smoothstep(0.55, 1.0, uPulseAge));

  vec3 q = uRot * (pos * uScale);
  float depth = 3.4 - q.z;
  float persp = 2.6 / depth;
  vec2 proj = q.xy * persp;
  // Fit the scene to the shorter side of the viewport.
  vec2 fitv = uAspect >= 1.0 ? vec2(1.0 / uAspect, 1.0) : vec2(1.0, uAspect);
  vec2 sp = proj * fitv + uOffset;
  // The visitor's pointer is a probe: the lattice parts around it and the nearest points light up.
  vec2 dv = (sp - uPtr) * vec2(uAspect, 1.0);
  float dd2 = dot(dv, dv);
  float near = uPtrOn * exp(-dd2 * 16.0);
  sp += (dv / (sqrt(dd2) + 1e-4)) * vec2(1.0 / uAspect, 1.0) * near * 0.06;
  gl_Position = vec4(sp, 0.0, 1.0);
  gl_PointSize = uPixel * aA.y * persp * (1.35 + wave * 1.6 + near * 0.8);

  float c = aA.z;
  vec3 col = c < 0.5 ? uC0 : c < 1.5 ? uC1 : c < 2.5 ? uC2 : uC3;
  col = mix(col, uC2, wave * 0.85);
  vColor = col;
  float fog = smoothstep(4.6, 2.2, depth);
  vAlpha = (0.38 + 0.62 * fog) * (c < 0.5 ? 0.78 : 1.0) + wave * 0.6 + near * 0.45;
  if (uLight > 0.5) vAlpha *= 0.9;
}`;

const FRAG = `
precision mediump float;
varying vec3 vColor; varying float vAlpha;
uniform float uOpacity;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.12, d);
  gl_FragColor = vec4(vColor, core * vAlpha * uOpacity);
}`;

export interface LatticeState {
  stage: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

export type LatticeTheme = 'dark' | 'light';

const PALETTES: Record<LatticeTheme, number[][]> = {
  // One ink at three strengths and the one accent: no second hue.
  dark: [
    [0.66, 0.68, 0.72],
    [0.93, 0.93, 0.94],
    [1.0, 0.16, 0.44],
    [0.45, 0.47, 0.5],
  ],
  light: [
    [0.3, 0.32, 0.36],
    [0.04, 0.05, 0.06],
    [0.82, 0.07, 0.31],
    [0.55, 0.57, 0.6],
  ],
};

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}

export class LatticeRenderer {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private buffers: WebGLBuffer[] = [];
  private geo: LatticeGeometry;
  private u: Record<string, WebGLUniformLocation | null> = {};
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
  readonly current: LatticeState = { stage: 0, x: 0, y: 0, scale: 1, opacity: 0 };
  target: LatticeState = { stage: 0, x: 0, y: 0, scale: 1, opacity: 1 };
  /** When true, the scene holds still (reduced motion or the visitor paused it). */
  still = false;

  constructor(private canvas: HTMLCanvasElement, count: number, theme: LatticeTheme, tipHash?: string | null) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('webgl');
    this.gl = gl;
    this.theme = theme;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
    this.prog = prog;
    gl.useProgram(prog);
    for (const name of ['uStage', 'uTime', 'uPixel', 'uScale', 'uAspect', 'uOffset', 'uRot', 'uPulseOrigin', 'uPulseAge', 'uC0', 'uC1', 'uC2', 'uC3', 'uLight', 'uOpacity', 'uPtr', 'uPtrOn']) {
      this.u[name] = gl.getUniformLocation(prog, name);
    }
    this.geo = buildGeometry(count, tipHash);
    this.upload();
    this.applyTheme();
    this.resize();
  }

  private upload() {
    const { gl, prog, geo } = this;
    const bind = (name: string, data: Float32Array, size: number, slot: number) => {
      const buf = this.buffers[slot] ?? gl.createBuffer()!;
      this.buffers[slot] = buf;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    geo.targets.forEach((t, i) => bind(`aT${i}`, t, 3, i));
    bind('aA', geo.attrs, 4, 5);
  }

  /** Redraws the "seed" arrangement from a new block hash. */
  setTipHash(hash: string) {
    const { gl } = this;
    this.geo.targets[1] = seedFromHash(this.geo.count, hash);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[1]);
    gl.bufferData(gl.ARRAY_BUFFER, this.geo.targets[1], gl.STATIC_DRAW);
    if (!this.running) this.draw();
  }

  setTheme(theme: LatticeTheme) {
    this.theme = theme;
    this.applyTheme();
    if (!this.running) this.draw();
  }

  private applyTheme() {
    const { gl } = this;
    const pal = PALETTES[this.theme];
    gl.uniform3fv(this.u.uC0, pal[0]);
    gl.uniform3fv(this.u.uC1, pal[1]);
    gl.uniform3fv(this.u.uC2, pal[2]);
    gl.uniform3fv(this.u.uC3, pal[3]);
    gl.uniform1f(this.u.uLight, this.theme === 'light' ? 1 : 0);
    gl.enable(gl.BLEND);
    if (this.theme === 'dark') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.DEPTH_TEST);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (!this.running) this.draw();
  }

  setPointer(nx: number, ny: number) {
    this.pointer.x = nx;
    this.pointer.y = ny;
    this.pointer.moved = performance.now();
  }

  /** Sends a wave of activation through the lattice (a new block, or a click). */
  pulse(origin?: [number, number, number]) {
    this.pulseOrigin = origin ?? [0, 0.1, 0.4];
    this.pulseAge = 0;
    if (!this.running && !this.still) this.start();
  }

  /** Jumps straight to the target state (used for reduced motion and first paint). */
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
    // Critically damped easing toward the scroll-driven target: large surfaces move first, slowly.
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
    // The probe fades in while the pointer moves and out a moment after it rests.
    const want = !this.still && performance.now() - p.moved < 1400 ? 1 : 0;
    p.on += (want - p.on) * (1 - Math.exp(-dt * 3));
  }

  draw() {
    const { gl, u, current: c } = this;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (c.opacity < 0.005) return;
    const aspect = this.width / this.height;
    // Rotation: slow turn around Y (faster for the mind, calmer for blocks) plus pointer parallax.
    const yaw = (c.stage < 1 ? this.spin * 2.2 : this.spin) + this.pointer.sx * 0.35 - 0.35;
    const pitch = 0.18 + this.pointer.sy * 0.18 - (c.stage > 0.5 && c.stage < 1.5 ? 0.15 : 0);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
    // R = Rx(pitch) * Ry(yaw), column-major.
    const rot = new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
    gl.uniformMatrix3fv(u.uRot, false, rot);
    gl.uniform1f(u.uStage, Math.max(0, Math.min(4, c.stage)));
    gl.uniform1f(u.uTime, this.t);
    gl.uniform1f(u.uPixel, this.dpr * Math.max(2.4, Math.min(3.8, this.width / 460)));
    gl.uniform1f(u.uScale, c.scale);
    gl.uniform1f(u.uAspect, aspect);
    gl.uniform2f(u.uOffset, c.x, c.y);
    gl.uniform3fv(u.uPulseOrigin, this.pulseOrigin);
    gl.uniform1f(u.uPulseAge, this.pulseAge);
    gl.uniform1f(u.uOpacity, c.opacity);
    gl.uniform2f(u.uPtr, this.pointer.sx, -this.pointer.sy);
    gl.uniform1f(u.uPtrOn, this.pointer.on);
    gl.drawArrays(gl.POINTS, 0, this.geo.count);
  }

  dispose() {
    this.stop();
    const { gl } = this;
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteProgram(this.prog);
  }
}
