
export type G = CanvasRenderingContext2D;
export type Fill = string | CanvasGradient | CanvasPattern;
export type Pts = readonly number[];
export const TAU = Math.PI * 2;

const parsed = new Map<string, number[]>();
function rgb(c: string): number[] {
  let v = parsed.get(c);
  if (!v) {
    const s = c.length === 4 ? c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c.slice(1);
    const n = parseInt(s, 16);
    parsed.set(c, (v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]));
  }
  return v;
}
const hex = (r: number, g: number, b: number) => '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
export function mix(a: string, b: string, t: number) {
  const x = rgb(a), y = rgb(b);
  return hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}
export const lite = (c: string, t: number) => mix(c, '#fff6e6', t);
export const dark = (c: string, t: number) => mix(c, '#14101c', t);
export function al(c: string, a: number) { const v = rgb(c); return `rgba(${v[0]},${v[1]},${v[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`; }

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

export interface Surface { c: HTMLCanvasElement; g: G }
export function surface(w: number, h: number): Surface | null {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  let c: HTMLCanvasElement | undefined;
  if (typeof document !== 'undefined') { c = document.createElement('canvas'); c.width = w; c.height = h; }
  else if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h) as unknown as HTMLCanvasElement;
  const g = c?.getContext('2d');
  return c && g ? { c, g } : null;
}

type Tex = 'grain' | 'mottle' | 'streak' | 'speck';
const texes = new Map<Tex, HTMLCanvasElement>();
function texture(kind: Tex): HTMLCanvasElement | null {
  const had = texes.get(kind);
  if (had) return had;
  const N = 128, s = surface(N, N);
  if (!s) return null;
  const img = s.g.createImageData(N, N), d = img.data, R = rng(hash(kind));
  const put = (i: number, v: number) => { const o = i * 4, c = v > 0 ? 255 : 0; d[o] = d[o + 1] = d[o + 2] = c; d[o + 3] = Math.min(255, Math.abs(v) * 255); };
  if (kind === 'grain') for (let i = 0; i < N * N; i++) put(i, (R() + R() - 1) * 0.9);
  else if (kind === 'speck') for (let i = 0; i < N * N; i++) { const v = R(); put(i, v < 0.07 ? -R() : v > 0.95 ? R() * 0.8 : 0); }
  else {
    const acc = new Float32Array(N * N);
    const octave = (nx: number, ny: number, amp: number) => {
      const L = Float32Array.from({ length: nx * ny }, () => R() * 2 - 1);
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * ny, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), r0 = iy * nx, r1 = ((iy + 1) % ny) * nx;
        for (let x = 0; x < N; x++) {
          const fx = (x / N) * nx, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), jx = (ix + 1) % nx;
          const a = L[r0 + ix] + (L[r0 + jx] - L[r0 + ix]) * sx, b = L[r1 + ix] + (L[r1 + jx] - L[r1 + ix]) * sx;
          acc[y * N + x] += (a + (b - a) * sy) * amp;
        }
      }
    };
    if (kind === 'mottle') { octave(4, 4, 0.7); octave(8, 8, 0.5); octave(16, 16, 0.35); octave(32, 32, 0.25); }
    else { octave(2, 32, 0.7); octave(4, 64, 0.5); octave(8, 16, 0.3); }
    for (let i = 0; i < N * N; i++) put(i, acc[i]);
  }
  s.g.putImageData(img, 0, 0);
  texes.set(kind, s.c);
  return s.c;
}

const sprites = new Map<string, HTMLCanvasElement>();
function sprite(c: string, hard: number): HTMLCanvasElement | null {
  const k = c + hard;
  let s = sprites.get(k);
  if (s) return s;
  const f = surface(64, 64);
  if (!f) return null;
  const g = f.g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (hard > 0) { g.addColorStop(0, al(c, 1)); g.addColorStop(hard, al(c, 1)); g.addColorStop((1 + hard) / 2, al(c, 0.45)); g.addColorStop(1, al(c, 0)); }
  else { g.addColorStop(0, al(c, 1)); g.addColorStop(0.25, al(c, 0.62)); g.addColorStop(0.5, al(c, 0.28)); g.addColorStop(0.75, al(c, 0.08)); g.addColorStop(1, al(c, 0)); }
  f.g.fillStyle = g; f.g.fillRect(0, 0, 64, 64);
  if (sprites.size > 160) sprites.clear();
  sprites.set(k, (s = f.c));
  return s;
}

const pool: Surface[] = [];
function scratch(i: number, w: number, h: number) {
  w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
  let s = pool[i];
  if (!s) { const n = surface(w, h); if (!n) return null; s = pool[i] = n; }
  else if (s.c.width !== w || s.c.height !== h) { s.c.width = w; s.c.height = h; }
  s.g.setTransform(1, 0, 0, 1, 0, 0); s.g.globalAlpha = 1; s.g.globalCompositeOperation = 'source-over';
  s.g.clearRect(0, 0, w, h);
  return s;
}

const SANS = '-apple-system, "Helvetica Neue", Inter, Arial, sans-serif';
export const SERIF = 'Georgia, "Times New Roman", serif';
export const HAND = '"Bradley Hand", "Segoe Print", "Chalkboard SE", "Comic Sans MS", cursive';

export class P {
  g: G;
  R: () => number;
  l: number; t: number; r: number; b: number;
  k: number;
  m: number[];
  W: number; H: number;
  depth = 0;

  constructor(g: G, R: () => number, m: number[], W: number, H: number, ext: number[]) {
    this.g = g; this.R = R; this.m = m; this.W = W; this.H = H;
    this.k = Math.hypot(m[0], m[1]);
    [this.l, this.t, this.r, this.b] = ext;
    g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    g.lineCap = 'round'; g.lineJoin = 'round';
  }
  get w() { return this.r - this.l; }
  get h() { return this.b - this.t; }

  rnd(a = 0, b = 1) { return a + (b - a) * this.R(); }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.R() * a.length)]; }

  lin(x0: number, y0: number, x1: number, y1: number, ...s: (string | number)[]): CanvasGradient { return stops(this.g.createLinearGradient(x0, y0, x1, y1), s); }
  rad(x: number, y: number, r0: number, r1: number, ...s: (string | number)[]): CanvasGradient { return stops(this.g.createRadialGradient(x, y, r0, x, y, Math.max(r1, r0 + 0.01)), s); }
  v(y0: number, y1: number, ...s: (string | number)[]) { return this.lin(0, y0, 0, y1, ...s); }
  hz(x0: number, x1: number, ...s: (string | number)[]) { return this.lin(x0, 0, x1, 0, ...s); }

  rect(x: number, y: number, w: number, h: number, f: Fill) { this.g.fillStyle = f; this.g.fillRect(x, y, w, h); }
  all(f: Fill) { this.rect(this.l, this.t, this.w, this.h, f); }
  band(y0: number, y1: number, f: Fill) { this.rect(this.l, y0, this.w, y1 - y0, f); }

  path(p: Pts, close = true) {
    const g = this.g; g.beginPath(); g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    if (close) g.closePath();
  }
  poly(p: Pts, f: Fill) { this.path(p); this.g.fillStyle = f; this.g.fill(); }
  curve(p: Pts, close = true, move = true) {
    const g = this.g, n = p.length / 2;
    const X = (i: number) => p[2 * (close ? (i + n) % n : Math.max(0, Math.min(n - 1, i)))];
    const Y = (i: number) => p[2 * (close ? (i + n) % n : Math.max(0, Math.min(n - 1, i))) + 1];
    if (move) { g.beginPath(); g.moveTo(p[0], p[1]); } else g.moveTo(p[0], p[1]);
    for (let i = 0; i < (close ? n : n - 1); i++) {
      g.bezierCurveTo(X(i) + (X(i + 1) - X(i - 1)) / 6, Y(i) + (Y(i + 1) - Y(i - 1)) / 6, X(i + 1) - (X(i + 2) - X(i)) / 6, Y(i + 1) - (Y(i + 2) - Y(i)) / 6, X(i + 1), Y(i + 1));
    }
    if (close) g.closePath();
  }
  blob(p: Pts, f: Fill) { this.curve(p); this.g.fillStyle = f; this.g.fill(); }
  d(s: string) {
    const g = this.g, t = parse(s);
    g.beginPath();
    for (let i = 0; i < t.length;) {
      const c = t[i++];
      if (c === 0) { g.moveTo(t[i], t[i + 1]); i += 2; }
      else if (c === 1) { g.lineTo(t[i], t[i + 1]); i += 2; }
      else if (c === 2) { g.quadraticCurveTo(t[i], t[i + 1], t[i + 2], t[i + 3]); i += 4; }
      else if (c === 3) { g.bezierCurveTo(t[i], t[i + 1], t[i + 2], t[i + 3], t[i + 4], t[i + 5]); i += 6; }
      else g.closePath();
    }
  }
  shape(s: string, f: Fill) { this.d(s); this.g.fillStyle = f; this.g.fill(); }
  fill(f: Fill) { this.g.fillStyle = f; this.g.fill(); }
  stroke(f: Fill, w = 1) { this.g.strokeStyle = f; this.g.lineWidth = w; this.g.stroke(); }
  line(p: Pts, f: Fill, w = 1) { this.path(p, false); this.stroke(f, w); }
  arc(p: Pts, f: Fill, w = 1) { this.curve(p, false); this.stroke(f, w); }
  ell(x: number, y: number, rx: number, ry: number, f: Fill, rot = 0) { this.oval(x, y, rx, ry, rot); this.fill(f); }
  oval(x: number, y: number, rx: number, ry: number, rot = 0) { this.g.beginPath(); this.g.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); }
  dot(x: number, y: number, r: number, f: Fill) { this.ell(x, y, r, r, f); }
  ring(x: number, y: number, rx: number, ry: number, f: Fill, w = 1, rot = 0) { this.oval(x, y, rx, ry, rot); this.stroke(f, w); }
  rr(x: number, y: number, w: number, h: number, r: number) {
    const g = this.g; r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  box(x: number, y: number, w: number, h: number, r: number, f: Fill) { this.rr(x, y, w, h, r); this.fill(f); }

   
  in(fn: () => void) { this.g.save(); fn(); this.g.restore(); }
  at(x: number, y: number, rot: number, s: number | [number, number], fn: () => void) {
    const g = this.g; g.save(); g.translate(x, y); if (rot) g.rotate(rot);
    if (typeof s === 'number') { if (s !== 1) g.scale(s, s); } else g.scale(s[0], s[1]);
    fn(); g.restore();
  }
  clip(fn: () => void) { this.g.save(); this.g.clip(); fn(); this.g.restore(); }
  alpha(a: number, fn: () => void, mode: GlobalCompositeOperation = 'source-over') {
    const g = this.g, a0 = g.globalAlpha, m0 = g.globalCompositeOperation;
    g.globalAlpha = a0 * a; g.globalCompositeOperation = mode; fn(); g.globalAlpha = a0; g.globalCompositeOperation = m0;
  }
  add(a: number, fn: () => void) { this.alpha(a, fn, 'lighter'); }
  screen(a: number, fn: () => void) { this.alpha(a, fn, 'screen'); }
  mul(a: number, fn: () => void) { this.alpha(a, fn, 'multiply'); }

   
  soft(x: number, y: number, rx: number, ry: number, c: string, a = 1, hard = 0, rot = 0) {
    const g = this.g, s = sprite(c, hard), a0 = g.globalAlpha;
    g.globalAlpha = a0 * Math.max(0, Math.min(1, a));
    if (!s) { g.fillStyle = c; g.globalAlpha *= 0.5; g.beginPath(); g.ellipse(x, y, Math.max(0.01, rx * 0.6), Math.max(0.01, ry * 0.6), rot, 0, TAU); g.fill(); }
    else if (Math.abs(rot) > 0.08) { g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(s, -rx, -ry, rx * 2, ry * 2); g.restore(); }
    else g.drawImage(s, x - rx, y - ry, rx * 2, ry * 2);
    g.globalAlpha = a0;
  }
  glow(x: number, y: number, r: number, c: string, a = 1, ry = r) { this.add(1, () => this.soft(x, y, r, ry, c, a)); }
  shadow(x: number, y: number, rx: number, ry: number, a = 0.5, c = '#120c14') { this.soft(x, y, rx, ry, c, a, 0.3); }
  cast(trace: () => void, dx: number, dy: number, spread: number, a: number, c = '#120c14') {
    const g = this.g; g.save(); g.translate(dx, dy); trace();
    g.fillStyle = al(c, a * 0.7); g.fill();
    g.strokeStyle = al(c, a * 0.22);
    for (let i = 1; i <= 3; i++) { g.lineWidth = (spread * i) / 1.5; g.stroke(); }
    g.restore();
  }

  tex(kind: Tex, x: number, y: number, w: number, h: number, a: number, scale = 1, rot = 0) {
    const t = texture(kind);
    if (!t || w <= 0 || h <= 0) return;
    const g = this.g, pat = g.createPattern(t, 'repeat');
    if (!pat) return;
    g.save();
    g.globalAlpha *= a; g.fillStyle = pat;
    if (rot && Math.abs(Math.abs(rot) - Math.PI / 2) > 0.01) {
      g.beginPath(); g.rect(x, y, w, h); g.clip();
      g.translate(x, y); g.rotate(rot); g.scale(scale, scale);
      const e = (w + h) / scale; g.fillRect(-e, -e, e * 2, e * 2);
    } else if (rot) { g.translate(x + w, y); g.transform(0, scale, -scale, 0, 0, 0); g.fillRect(0, 0, h / scale, w / scale); }
    else { g.translate(x, y); g.scale(scale, scale); g.fillRect(0, 0, w / scale, h / scale); }
    g.restore();
  }

  dabs(n: number, c: Fill, w: number, fn: (i: number) => readonly number[]) {
    const g = this.g; g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'butt'; g.beginPath();
    for (let i = 0; i < n; i++) { const q = fn(i); g.moveTo(q[0], q[1]); g.lineTo(q[2], q[3]); if (i % 64 === 63) { g.stroke(); g.beginPath(); } }
    g.stroke(); g.lineCap = 'round';
  }
  dots(n: number, c: Fill, fn: (i: number) => readonly number[]) {
    const g = this.g; g.fillStyle = c; g.beginPath();
    for (let i = 0; i < n; i++) {
      const q = fn(i), x = q[0], y = q[1], rx = Math.max(0.05, q[2]), ry = Math.max(0.05, q[3] ?? q[2]);
      if (q[4] !== undefined && rx * this.k < 9) {
        const cs = Math.cos(q[4]), sn = Math.sin(q[4]), ax = cs * rx * 1.1, ay = sn * rx * 1.1, bx = -sn * ry * 2, by = cs * ry * 2;
        g.moveTo(x - ax, y - ay); g.quadraticCurveTo(x + bx, y + by, x + ax, y + ay); g.quadraticCurveTo(x - bx, y - by, x - ax, y - ay);
      } else { g.moveTo(x + rx, y); g.ellipse(x, y, rx, ry, q[4] ?? 0, 0, TAU); }
      if (i % 48 === 47) { g.fill(); g.beginPath(); }
    }
    g.fill();
  }

  text(s: string, x: number, y: number, size: number, f: Fill, o: { font?: string; weight?: number; align?: CanvasTextAlign; max?: number; italic?: boolean } = {}) {
    const g = this.g;
    g.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 700} ${size}px ${o.font ?? SANS}`;
    g.textAlign = o.align ?? 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = f;
    if (o.max) g.fillText(s, x, y, o.max); else g.fillText(s, x, y);
  }

  blur(amt: number, fn: () => void, a = 1, mode: GlobalCompositeOperation = 'source-over') {
    const f = Math.max(1.5, amt * this.k), i = this.depth * 2;
    const s = scratch(i, this.W / f, this.H / f);
    if (!s) { this.alpha(a, fn, mode); return; }
    const g0 = this.g, m0 = this.m, k0 = this.k, sx = s.c.width / this.W, sy = s.c.height / this.H;
    this.g = s.g; this.m = [m0[0] * sx, m0[1] * sy, m0[2] * sx, m0[3] * sy, m0[4] * sx, m0[5] * sy]; this.k = k0 * sx;
    s.g.setTransform(this.m[0], this.m[1], this.m[2], this.m[3], this.m[4], this.m[5]);
    s.g.lineCap = 'round'; s.g.lineJoin = 'round';
    this.depth++;
    try { fn(); } finally { this.depth--; this.g = g0; this.m = m0; this.k = k0; }
    let src = s;
    const up = amt > 2.5 ? scratch(i + 1, s.c.width * 2, s.c.height * 2) : null;
    if (up) { up.g.drawImage(s.c, 0, 0, up.c.width, up.c.height); src = up; }
    g0.save(); g0.setTransform(1, 0, 0, 1, 0, 0); g0.globalAlpha = a; g0.globalCompositeOperation = mode; g0.imageSmoothingEnabled = true;
    g0.drawImage(src.c, 0, 0, this.W, this.H);
    g0.restore();
  }
}

function stops(g: CanvasGradient, s: (string | number)[]) {
  if (typeof s[0] === 'number') { for (let i = 0; i < s.length; i += 2) g.addColorStop(s[i] as number, s[i + 1] as string); }
  else for (let i = 0; i < s.length; i++) g.addColorStop(s.length > 1 ? i / (s.length - 1) : 0, s[i] as string);
  return g;
}

const paths = new Map<string, number[]>();
const CMD: Record<string, number> = { M: 0, L: 1, Q: 2, C: 3, Z: 4 };
function parse(s: string) {
  let t = paths.get(s);
  if (!t) {
    t = (s.match(/[MLQCZ]|-?\d*\.?\d+/g) ?? []).map((v) => CMD[v] ?? +v);
    if (paths.size > 600) paths.clear();
    paths.set(s, t);
  }
  return t;
}

export interface Look {
  tilt?: number;
  crop?: number;
  warm?: string; cool?: string;
  vignette?: number;
  grain?: number;
  bloom?: number;
}

export function frame(w: number, h: number, look: Look = {}) {
  const tilt = ((look.tilt ?? 1.2) * Math.PI) / 180, c = Math.abs(Math.cos(tilt)), s = Math.abs(Math.sin(tilt));
  const fit = Math.min(w / 400, h / 300), cover = Math.max(w / 400, h / 300);
  const k = fit * Math.max(Math.min(cover / fit, look.crop ?? 1.18), cover / fit / 2.5);
  const W = Math.ceil(w * c + h * s) + 2, H = Math.ceil(w * s + h * c) + 2;
  return { tilt, k, W, H, m: [k, 0, 0, k, W / 2 - 200 * k, H / 2 - 150 * k], ext: [200 - W / 2 / k - 2, 150 - H / 2 / k - 2, 200 + W / 2 / k + 2, 150 + H / 2 / k + 2] };
}

export function shoot(g: G, w: number, h: number, seed: number, look: Look, draw: (p: P) => void) {
  if (!(w > 0 && h > 0)) return;
  const { tilt, m, W, H, ext } = frame(w, h, look);
  const sheet = scratch(9, W, H);
  g.save();
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const G2 = sheet ? sheet.g : g;
  if (!sheet) { g.beginPath(); g.rect(0, 0, w, h); g.clip(); m[4] -= (W - w) / 2; m[5] -= (H - h) / 2; }
  const p = new P(G2, rng(seed), m, W, H, ext);
  draw(p);
  G2.setTransform(1, 0, 0, 1, 0, 0); G2.globalAlpha = 1; G2.globalCompositeOperation = 'source-over';

  const bloom = look.bloom ?? 0.16;
  const s = sheet && bloom > 0 ? scratch(8, W / 12, H / 12) : null;
  if (sheet && s) {
    s.g.drawImage(sheet.c, 0, 0, s.c.width, s.c.height);
    G2.globalCompositeOperation = 'soft-light'; G2.globalAlpha = Math.min(1, bloom * 2.4);
    G2.drawImage(s.c, 0, 0, W, H);
    if (bloom > 0.2) {
      s.g.globalCompositeOperation = 'multiply'; s.g.drawImage(s.c, 0, 0);
      s.g.globalCompositeOperation = 'source-over';
      G2.globalCompositeOperation = 'screen'; G2.globalAlpha = bloom;
      G2.drawImage(s.c, 0, 0, W, H);
    }
    G2.globalAlpha = 1;
  }
  const warm = look.warm ?? '#ffb36a';
  G2.globalCompositeOperation = 'soft-light';
  G2.fillStyle = p.lin(0, 0, W, H, al(warm, 0.55), al(warm, 0), al(look.cool ?? '#2a4a8a', 0.5));
  G2.fillRect(0, 0, W, H);
  G2.globalCompositeOperation = 'source-over';
  if (sheet) {
    g.save(); g.translate(w / 2, h / 2); g.rotate(tilt); g.drawImage(sheet.c, -W / 2, -H / 2); g.restore();
  }
  g.save(); g.translate(w / 2, h / 2); g.scale(w / 2, h / 2);
  const vg = look.vignette ?? 0.42;
  g.fillStyle = stops(g.createRadialGradient(0, 0, 0.55, 0, 0, 1.45), [0, 'rgba(14,8,16,0)', 0.55, `rgba(14,8,16,${(vg * 0.45).toFixed(3)})`, 1, `rgba(14,8,16,${vg})`]);
  g.fillRect(-1, -1, 2, 2);
  g.restore();
  const t = texture('grain'), pat = t && g.createPattern(t, 'repeat');
  if (pat) {
    const z = Math.max(1, Math.round(Math.min(w, h) / 330));
    if (z > 1) g.scale(z, z); g.globalAlpha = look.grain ?? 0.075; g.fillStyle = pat;
    g.fillRect(0, 0, w / z + 1, h / z + 1);
  }
  g.restore();
}
