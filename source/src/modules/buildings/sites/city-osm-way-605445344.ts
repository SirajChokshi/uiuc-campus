
import { SURF, mixc, shade, type Edge, type MassSite, type MeshBuf, type Site } from './_api.ts';

const TAU = 6.2832, PI = 3.1416;
const WALL = SURF.block;
const { sin, cos, min, max, abs, floor, hypot } = Math;
const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sm = (a: number, b: number, v: number) => { const t = cl((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (i: number, j = 0) => { let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x: number, y: number) {
  const i = floor(x), j = floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return p + (q - p) * b;
}
const fbm = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.3 + 7, y * 2.3 + 3) * 0.4;
function vivid(c: number) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, l = r * 0.3 + g * 0.59 + b * 0.11, f = (v: number) => cl(Math.round((l + (v - l) * 1.3) * 0.97), 0, 255);
  return (f(r) << 16) | (f(g) << 8) | f(b);
}
const M = mixc, K = shade;

type Field = (s: number, y: number) => number;

class Wall {
  m: MeshBuf; e: Edge; y0: number; L: number; H: number; rise: number;
    q: number;
  o: number; step: number; seed = 1; bg: Field = () => 0x808080;
  constructor(k: MassSite, e: Edge, q: number, rise: number) {
    this.m = k.m; this.e = e; this.q = q; this.L = e.len; this.rise = rise;
    const d = k.doors[0];
    this.y0 = d ? d.ground + d.rise : k.mass.y0; this.H = k.mass.y1 - this.y0;
    this.o = q ? 0.01 : 0.025; this.step = q ? 0.0005 : 0.002;
    this.m.paint({ s: WALL, c: 0 }, 0, k.gr);
  }
  r() { return hash(this.seed++, 977); }
  rr(a: number, b: number) { return a + (b - a) * this.r(); }
  n(full: number, near = full * 0.4, far = 0) { return Math.round(this.q === 2 ? full : this.q === 1 ? near * (this.rise ? 0.85 : 0.6) : far); }
  first = 0; link = 0;
  begin() { this.first = this.v(0.01, -0.5, 0x808080); this.link = this.m.ni; this.t(this.first, this.first, this.first); }
  end() { const last = this.v(this.L - 0.01, this.H, 0x808080); this.m.idx[this.link + 1] = this.m.idx[this.link + 2] = last; }
  up(n = 1) { this.o += this.step * n; return this; }
  top(s: number) { return this.H + this.rise * (1 - abs((2 * s) / this.L - 1)); }
  v(s: number, y: number, c: number) {
    s = cl(s, 0.01, this.L - 0.01); y = min(y, this.top(s) - 0.01);
    const e = this.e, x = e.a[0] + e.tx * s + e.nx * this.o, z = e.a[1] + e.tz * s + e.nz * this.o, Y = this.y0 + y;
    this.m.col = vivid(c);
    return this.m.v(x, Y, z, e.nx, 0, e.nz, x * e.nz - z * e.nx, Y);
  }
  t(a: number, b: number, c: number) { this.m.tri(a, b, c); }
  quad(s0: number, y0: number, c0: number, s1: number, y1: number, c1: number, s2: number, y2: number, c2: number, s3: number, y3: number, c3: number) {
    this.m.q(this.v(s0, y0, c0), this.v(s1, y1, c1), this.v(s2, y2, c2), this.v(s3, y3, c3));
  }
  box(s0: number, y0: number, s1: number, y1: number, lo: number, hi = lo) { this.quad(s0, y0, lo, s1, y0, lo, s1, y1, hi, s0, y1, hi); }
  side(s0: number, y0: number, s1: number, y1: number, l: number, r: number) { this.quad(s0, y0, l, s1, y0, r, s1, y1, r, s0, y1, l); }
  field(s0: number, s1: number, lo: (s: number) => number, hi: (s: number) => number, f: Field, cell: number, rows = 0) {
    const nx = max(1, Math.round((s1 - s0) / cell)), ny = rows || max(1, Math.round((hi(s0) - lo(s0)) / cell)), b = this.m.nv;
    for (let i = 0; i <= nx; i++) {
      const s = s0 + ((s1 - s0) * i) / nx, a = lo(s), z = max(a, hi(s));
      for (let j = 0; j <= ny; j++) {
        const inner = i > 0 && i < nx && j > 0 && j < ny && this.q > 0;
        const ss = s + (inner ? (hash(i, j + 31) - 0.5) * cell * 0.6 : 0), y = a + ((z - a) * (j + (inner ? (hash(i, j + 77) - 0.5) * 0.6 : 0))) / ny;
        this.v(ss, y, f(ss, y));
      }
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const p = b + i * (ny + 1) + j; this.m.q(p, p + ny + 1, p + ny + 2, p + 1); }
  }
  blob(s: number, y: number, rx: number, ry: number, c: number, rim: number | Field = this.bg, n = 8, rot = 0, wob = 0.25, lx = 0, ly = 0) {
    const cr = cos(rot), sr = sin(rot), mid = this.v(s + lx * rx, y + ly * ry, c), b = this.m.nv, k = this.seed;
    this.seed += n;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, w = 1 + (hash(k + i, 5) - 0.5) * 2 * wob, u = cos(a) * rx * w, v = sin(a) * ry * w;
      const S = s + u * cr - v * sr, Y = y + u * sr + v * cr;
      this.v(S, Y, typeof rim === 'number' ? rim : rim(S, Y));
    }
    for (let i = 0; i < n; i++) this.t(mid, b + i, b + ((i + 1) % n));
  }
  stroke(s: number, y: number, a: number, l: number, w: number, c0: number, c1: number, bend = 0, seg = 2, c2 = c1) {
    let px = s, py = y, prev = -1;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, d = a + bend * t, u = cos(d), v = sin(d);
      if (i === seg) { const e = this.v(px, py, c2); this.t(prev, e, prev + 1); break; }
      const h = (w / 2) * (i === 0 ? 0.7 : 1 - t * 0.5), c = M(c0, c1, min(1, t / 0.7)), p = this.v(px + v * h, py - u * h, c);
      this.v(px - v * h, py + u * h, c);
      if (prev >= 0) this.m.q(prev, p, p + 1, prev + 1);
      prev = p; px += (u * l) / seg; py += (v * l) / seg;
    }
  }
  petal(s: number, y: number, a: number, l: number, w: number, root: number, mid: number, tip: number, bend = 0, round = 0.55) {
    const u = cos(a), v = sin(a), a2 = a + bend, u2 = cos(a2), v2 = sin(a2);
    const ms = s + u * l * round, my = y + v * l * round, es = ms + u2 * l * (1 - round), ey = my + v2 * l * (1 - round), h = w / 2;
    const R = this.v(s, y, root), A = this.v(ms + v * h, my - u * h, K(mid, 0.86)), T = this.v(es, ey, tip), B = this.v(ms - v * h, my + u * h, K(mid, 1.08));
    if (this.q < 2 || l < 0.2) { this.m.q(R, A, T, B); return; }
    const C = this.v(ms, my, K(mid, 1.12));
    const k = 0.55, fs = ms + (es - ms) * k, fy = my + (ey - my) * k, A2 = this.v(fs + v2 * h * 0.7, fy - u2 * h * 0.7, M(K(mid, 0.88), tip, 0.5)), B2 = this.v(fs - v2 * h * 0.7, fy + u2 * h * 0.7, M(K(mid, 1.06), tip, 0.5));
    this.t(R, A, C); this.t(R, C, B); this.t(A, A2, C); this.t(C, A2, T); this.t(C, T, B2); this.t(C, B2, B);
  }
  line(p: number[], w0: number, w1: number, c0: number, c1 = c0) {
    const n = p.length / 2, b = this.m.nv;
    for (let i = 0; i < n; i++) {
      const i0 = max(0, i - 1), i1 = min(n - 1, i + 1), dx = p[i1 * 2] - p[i0 * 2], dy = p[i1 * 2 + 1] - p[i0 * 2 + 1], l = hypot(dx, dy) || 1, t = i / (n - 1), h = (w0 + (w1 - w0) * t) / 2, c = M(c0, c1, t);
      this.v(p[i * 2] + (dy / l) * h, p[i * 2 + 1] - (dx / l) * h, K(c, 0.85)); this.v(p[i * 2] - (dy / l) * h, p[i * 2 + 1] + (dx / l) * h, K(c, 1.1));
      if (i) this.m.q(b + i * 2 - 2, b + i * 2, b + i * 2 + 1, b + i * 2 - 1);
    }
  }
  fan(p: number[], c: number | Field) {
    const b = this.m.nv;
    for (let i = 0; i < p.length; i += 2) this.v(p[i], p[i + 1], typeof c === 'number' ? c : c(p[i], p[i + 1]));
    for (let i = 2; i < p.length / 2; i++) this.t(b, b + i - 1, b + i);
  }
}


function clouds(w: Wall, s: number, y: number, size: number, n: number, c = 0xdfe4e6) {
  for (let i = 0; i < n; i++) {
    const x = s + w.rr(-1, 1) * size, yy = y + (x - s) * 0.35 + w.rr(-0.3, 0.3) * size, r = size * w.rr(0.15, 0.32), g = w.bg(x, yy);
    w.blob(x, yy, r * 1.5, r * 0.6, M(g, c, w.rr(0.35, 0.65)), w.bg, w.q === 2 ? 7 : 5, w.rr(0.4, 0.8), 0.4, 0.1, 0.2);
  }
}

function dabs(w: Wall, s0: number, s1: number, y0: number, y1: number, n: number, l: number, a: number, spread: number, amt = 0.14, f: Field = w.bg) {
  for (let i = 0; i < n; i++) {
    const s = w.rr(s0, s1), y = w.rr(y0, y1), c = f(s, y), k = w.rr(-1, 1) * amt;
    w.stroke(s, y, a + w.rr(-spread, spread), l * w.rr(0.6, 1.3), l * 0.28, K(c, 1 + k), K(c, 1 + k * 0.5), w.rr(-0.4, 0.4), 1);
  }
}

function grass(w: Wall, s0: number, s1: number, y: number, h: number, n: number, dark = 0x2f4a26, light = 0x8a9a52) {
  for (let i = 0; i < n; i++) {
    const s = w.rr(s0, s1), l = h * w.rr(0.35, 1.1), lean = w.rr(-0.45, 0.45), c = M(0x4f6e38, light, w.r());
    w.stroke(s, y - 0.05, 1.57 + lean, l, (w.q === 2 ? 0.04 : 0.065) * w.rr(0.7, 1.3), dark, c, lean * 1.6, w.q === 2 && l > 0.5 ? 3 : 1, M(c, 0xb0a878, 0.3));
  }
}

function leafy(w: Wall, s: number, y: number, rx: number, ry: number, n: number, dark = 0x2c4426, light = 0x6f8a48) {
  for (let i = 0; i < n; i++) {
    const a = w.rr(0, TAU), d = Math.sqrt(w.r()), x = s + cos(a) * rx * d, yy = y + sin(a) * ry * d, lit = cl(0.45 + sin(a) * d * 0.4 + w.rr(-0.25, 0.25));
    w.petal(x, yy, w.rr(0.2, 2.9), w.rr(0.14, 0.26), 0.09, dark, M(dark, light, lit), M(dark, light, min(1, lit + 0.15)), w.rr(-0.5, 0.5));
  }
}

function stem(w: Wall, s: number, y: number, foot: number, leaves: number, c = 0x4a6a34, size = 0.3) {
  const mid = (s + foot) / 2 + w.rr(-0.08, 0.08);
  w.line([foot, -0.05, mid, y * 0.5, s, y], 0.04, 0.028, K(c, 0.7), K(c, 1.15));
  for (let i = 0; i < leaves; i++) {
    const t = 0.18 + (0.68 * (i + w.r() * 0.6)) / max(1, leaves), x = t < 0.5 ? foot + (mid - foot) * t * 2 : mid + (s - mid) * (t - 0.5) * 2, d = i % 2 ? 1 : -1, l = size * w.rr(0.7, 1.2) * (1.15 - t * 0.4);
    w.petal(x, y * t, d > 0 ? w.rr(0.3, 1.0) : PI - w.rr(0.3, 1.0), l, l * 0.36, 0x2c4426, M(0x45683a, 0x6a8a4a, w.r()), 0x7a9050, -d * w.rr(0.4, 0.9), 0.45);
  }
}

function cone(w: Wall, s: number, y: number, r: number, tilt = 0) {
  if (!w.q) { w.fan([s, y + r * 0.1, s - r, y - r * 0.5, s - r * 0.4, y - r * 0.95, s + r * 0.4, y - r * 0.95, s + r, y - r * 0.5], (_x, yy) => M(0xc8a0c4, 0x9a6a98, cl(1 + (yy - y) / r))); w.up(); w.blob(s, y, r * 0.3, r * 0.28, 0x6a4430, 0x5a3828, 5, 0, 0); w.up(); return; }
  const n = w.n(17, 10);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = pass; i < n; i += 2) {
      const t = ((i + 0.5) / n) * 2 - 1, a = -1.57 + t * 1.75 + tilt, l = r * w.rr(0.85, 1.12) * (1 - abs(t) * 0.15);
      const mid = pass ? M(0xb984b4, 0xcfa0c8, w.r()) : M(0x8e5e92, 0xa070a0, w.r());
      w.petal(s + t * r * 0.2, y - 0.02, a, l, r * (w.q === 2 ? 0.24 : 0.34), 0x74487a, mid, M(mid, 0xe0c0da, 0.5), -t * 0.75, 0.45);
    }
    w.up();
  }
  w.blob(s, y + r * 0.08, r * 0.3, r * 0.3, 0x7e5236, 0x3e2820, w.n(10, 7), 0, 0.08, 0.3, 0.35);
  if (w.q === 2) { w.up(); for (let i = 0; i < 7; i++) w.stroke(s + w.rr(-0.18, 0.18) * r, y + w.rr(-0.02, 0.22) * r, w.rr(0, TAU), r * 0.1, r * 0.06, 0xa87448, 0x5a3826, 0, 1); }
  w.up();
}

function sun(w: Wall, s: number, y: number, r: number, rot = 0, squash = 0.75, n0 = 16) {
  if (!w.q) { w.blob(s, y, r * 0.9, r * 0.9, 0xc8a040, 0xd8bc60, 6, 0, 0); return; }
  const n = w.n(n0, n0 * 0.65), cr = cos(rot), sr = sin(rot);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = pass; i < n; i += 2) {
      const a = (i / n) * TAU + w.rr(-0.1, 0.1), u = cos(a) * squash, v = sin(a), d = Math.atan2(u * sr + v * cr, u * cr - v * sr), l = r * hypot(u, v) * w.rr(0.85, 1.08);
      const k = w.rr(0.92, 1.06); w.petal(s, y, d, l, r * (n0 < 15 ? 0.36 : 0.27), 0x8e6c28, K(pass ? 0xc8a440 : 0x9e7c2c, k), K(pass ? 0xd6ba68 : 0xb09040, k), w.rr(-0.3, 0.3));
    }
    w.up();
  }
  w.blob(s, y, r * 0.34 * squash, r * 0.34, 0x4a3020, 0x7a5a30, w.n(10, 7), rot, 0.08, -0.1, -0.2);
  w.up();
}

function lily(w: Wall, s: number, y: number, r: number, rot: number) {
  if (!w.q) { w.blob(s, y, r, r, 0xd0b040, 0xd8c060, 5); return; }
  for (let i = 0; i < 6; i++) w.petal(s, y, rot + (i / 6) * TAU, r * w.rr(0.85, 1.15), r * 0.4, 0x8e7020, 0xccaa38, 0xdcc060, 0.5);
  w.up(); w.blob(s, y, r * 0.2, r * 0.2, 0x8a6a20, 0xb08a28, 5); w.up();
}

function iris(w: Wall, s: number, y: number, r: number) {
  if (!w.q) { w.blob(s, y - r * 0.3, r * 0.7, r, 0xc8ccd8, 0xdfe2ea, 6, 0, 0); return; }
  for (const a of [1.2, 1.95, 0.5, 2.65]) w.petal(s, y, a + w.rr(-0.1, 0.1), r * 0.75, r * 0.5, 0x8a8ca8, 0xc4c6d6, 0xe4e6ee, a < 1.57 ? 0.4 : -0.4);
  w.up();
  for (const a of [-0.75, -2.4, -1.57]) w.petal(s, y, a, r, r * 0.62, 0x7a7c9c, 0xc8cad8, 0xe6e8f0, a > -1.5 ? -0.5 : a < -1.6 ? 0.5 : 0.05);
  w.up();
  if (w.q === 2) for (const a of [-0.9, -2.25, -1.57]) w.stroke(s, y, a, r * 0.5, r * 0.14, 0xd8b040, 0x8a88b0, 0, 1);
  w.up();
}

function hive(w: Wall, s: number, y: number, a: number, b: number, n: number, h = 0.42, lift = 0.1) {
  const top = y + n * h;
  w.quad(s - a, y + lift, 0xa89878, s, y, 0xb8a888, s, top, 0xc4b494, s - a, top + lift, 0xb4a484);
  w.quad(s, y, 0xcfc0a0, s + b, y + lift, 0xd4c6a6, s + b, top + lift, 0xe4d8bc, s, top, 0xe0d4b6);
  if (!w.q) return;
  w.up();
  w.quad(s - a - 0.03, top + lift, 0x9a8a6c, s, top, 0xa89878, s, top + 0.06, 0xd0c4a8, s - a - 0.03, top + lift + 0.06, 0xc8bca0);
  w.quad(s, top, 0xb8a888, s + b + 0.03, top + lift, 0xb8a888, s + b + 0.03, top + lift + 0.06, 0xeae0c8, s, top + 0.06, 0xeae0c8);
  for (let i = 0; i < n; i++) {
    const yy = y + i * h;
    if (i) { w.line([s - a, yy + lift, s, yy, s + b, yy + lift], 0.025, 0.025, 0x7a6a50); }
    const hy = yy + h * 0.68;
    w.stroke(s - a * 0.68, hy + lift * 0.68, -Math.atan2(lift, a), a * 0.36, 0.05, 0x5a4a38, 0x8a7a60, 0, 1);
    w.stroke(s + b * 0.32, hy + lift * 0.32, Math.atan2(lift, b), b * 0.4, 0.05, 0x6a5a44, 0xa89878, 0, 1);
  }
  w.up();
}

function bee(w: Wall, s: number, y: number, r: number, a: number, under: number) {
  if (!w.q) return;
  const u = cos(a), v = sin(a), f = u < 0 ? -1 : 1, P = (x: number, yy: number): [number, number] => [s + (u * x - v * yy * f) * r, y + (v * x + u * yy * f) * r];
  const n = w.n(8, 6), big = w.q === 2 && r > 0.2;
  for (const [d, l] of [[0.55, 1.25], [1.0, 1.0]]) w.petal(...P(0.25, 0.2), a + (PI - d) * f, r * l, r * 0.5, M(under, 0x9aa0a4, 0.5), M(under, 0xe4e8ea, 0.6), M(under, 0xd0d6da, 0.4), 0, 0.6);
  w.up();
  if (big) for (const x of [0.05, 0.28, 0.48]) w.line([...P(x, -0.15), ...P(x + 0.02, -0.45), ...P(x - 0.18, -0.62)], r * 0.09, r * 0.05, 0x3a2e24);
  const seg = w.n(6, 4), X = (t: number) => -1.05 + t * 1.2, Wd = (t: number) => 0.4 * Math.sqrt(max(0.02, sin(PI * (0.04 + t * 0.82)))), Y = (t: number) => -0.18 * (1 - t) * (1 - t);
  for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg, c = i % 2 ? 0xb08a50 : 0x4a3a2a, c1 = i % 2 ? 0x8a6a3c : 0x3a2e24;
    const lo = (t: number) => P(X(t), Y(t) - Wd(t) * f), hi = (t: number) => P(X(t), Y(t) + Wd(t) * f);
    w.quad(...lo(t0), K(c, f > 0 ? 0.7 : 1.15), ...lo(t1), K(c1, f > 0 ? 0.7 : 1.15), ...hi(t1), K(c1, f > 0 ? 1.15 : 0.7), ...hi(t0), K(c, f > 0 ? 1.15 : 0.7));
  }
  w.up();
  w.blob(...P(0.28, 0.03), r * 0.33, r * 0.31, 0xa48a60, 0x5e4a34, n, a, 0.15);
  w.blob(...P(0.66, -0.05), r * 0.19, r * 0.23, 0x4e4034, 0x2a221c, 6, a, 0.05);
  if (big) w.line([...P(0.78, 0.05), ...P(1.0, 0.28), ...P(1.18, 0.2)], r * 0.05, r * 0.03, 0x3a2e24);
  w.up();
}

type Kind = 'monarch' | 'swallow' | 'sulphur';
function fly(w: Wall, s: number, y: number, r: number, rot: number, kind: Kind, open = 1) {
  const cr = cos(rot), sr = sin(rot);
  const P = (d: number, x: number, yy: number): [number, number] => { const u = d * x * r * open, v = yy * r; return [s + u * cr - v * sr, y + u * sr + v * cr]; };
  const edge = kind === 'sulphur' ? 0xd8d0a8 : 0x2a201c, c0 = kind === 'monarch' ? 0x8a5420 : kind === 'swallow' ? 0x3a2a24 : 0xc8c098, c1 = kind === 'monarch' ? 0xc8903a : kind === 'swallow' ? 0x4a3428 : 0xe6e0c0;
  const fore = [0.12, 0.42, 0.4, 0.72, 0.78, 0.98, 1.0, 0.95, 1.02, 0.72, 0.92, 0.42, 0.8, 0.14, 0.5, 0.02];
  const hind = [0.5, 0.06, 0.82, 0.08, 0.9, -0.18, 0.82, -0.45, 0.62, -0.66, 0.38, -0.74, 0.18, -0.62, 0.08, -0.3];
  const wing = (d: number, o: number[], ox: number, oy: number, k: number, ci: number, co: number) => {
    const p = [...P(d, ox, oy)];
    for (let i = 0; i < o.length; i += 2) { const j = d > 0 ? o.length - 2 - i : i; p.push(...P(d, ox + (o[j] - ox) * k, oy + (o[j + 1] - oy) * k)); }
    const [cx, cy] = [p[0], p[1]];
    w.fan(p, (x, yy) => M(ci, co, cl(hypot(x - cx, yy - cy) / (r * 0.8))));
  };
  for (const d of [-1, 1]) {
    wing(d, hind, 0.04, -0.05, 1, edge, edge); wing(d, fore, 0.04, 0.08, 1, edge, edge);
    if (kind === 'swallow') w.stroke(...P(d, 0.45, -0.6), rot - 1.57 + d * 0.35, r * 0.45, r * 0.16, edge, edge, 0, 1);
  }
  w.up();
  for (const d of [-1, 1]) { wing(d, hind, 0.08, -0.08, 0.8, c0, c1); wing(d, fore, 0.08, 0.1, 0.8, c0, c1); }
  w.up();
  if (w.q && r > 0.2) {
    for (const d of [-1, 1]) {
      if (kind === 'swallow') {
        const ang = (x: number, yy: number) => rot + Math.atan2(yy, d * x * open);
        for (let i = 0; i < 7; i++) { const t = i / 6; w.petal(...P(d, 0.22 + t * 0.6, -0.42 + t * 1.12), ang(0.6, 1.1), r * (0.26 - t * 0.08), r * 0.15, 0xb89a40, 0xd8c058, 0xdec868); }
        for (let i = 2; i < 7; i++) {
          w.stroke(...P(d, fore[i * 2] * 0.86 - 0.04, fore[i * 2 + 1] * 0.86), ang(fore[i * 2], fore[i * 2 + 1]), r * 0.1, r * 0.09, 0xd8c060, 0xe2cc70, 0, 1);
          if (i > 2) w.stroke(...P(d, hind[i * 2] * 0.8, hind[i * 2 + 1] * 0.8), ang(hind[i * 2], hind[i * 2 + 1]), r * 0.12, r * 0.11, 0xd8c060, 0xe2cc70, 0, 1);
        }
        w.stroke(...P(d, 0.24, -0.55), rot - 1.57, r * 0.12, r * 0.12, 0xb85a30, 0xc86a38, 0, 1);
      } else if (kind === 'monarch') {
        for (let i = 1; i < 7; i += w.q === 2 ? 1 : 2) {
          w.line([...P(d, 0.3, 0.25), ...P(d, fore[i * 2] * 0.85, fore[i * 2 + 1] * 0.85)], r * 0.035, r * 0.05, edge);
          w.line([...P(d, 0.25, -0.15), ...P(d, hind[i * 2] * 0.85, hind[i * 2 + 1] * 0.85)], r * 0.035, r * 0.05, edge);
        }
        if (w.q === 2) for (let i = 2; i < 7; i++) w.stroke(...P(d, fore[i * 2] * 0.9, fore[i * 2 + 1] * 0.9), rot + 1, r * 0.07, r * 0.06, 0xe8e0d0, 0xe8e0d0, 0, 1);
      }
    }
    w.up();
  }
  w.line([...P(1, 0, -0.5), ...P(1, 0, 0.1), ...P(1, 0, 0.4)], r * 0.08, r * 0.1, 0x2a201c, 0x3a2c24);
  if (w.q === 2 && r > 0.3) for (const d of [-1, 1]) w.line([...P(d, 0.02, 0.38), ...P(d, 0.15, 0.7), ...P(d, 0.28, 0.85)], r * 0.03, r * 0.03, 0x2a201c);
  w.up();
}


const sky = (s: number, y: number, H: number) => M(M(0x9cbad2, 0x5e8ec0, sm(1.3, H + 0.4, y)), 0xc0ced8, sm(0.55, 0.8, fbm(s * 1.3 + y * 0.8, y * 2.2)) * 0.5);
const meadow = (s: number, y: number, hz: number) => {
  const t = cl(y / hz), n = fbm(s * 1.6, y * 2.6);
  return M(M(0x34502a, 0x6a8650, t), M(0x2e4a28, 0x84964e, n), 0.45);
};

function swell(w: Wall, s0: number, s1: number, crest: (s: number) => number, lit: number, dark: number) {
  w.field(s0, s1, () => -0.5, crest, (s, y) => M(dark, lit, cl(sm(crest(s) - 0.7, crest(s), y) + (noise(s * 4, y * 4) - 0.5) * 0.3)), [1.2, 0.5, 0.25][w.q], w.n(3, 2, 1));
}
function treeline(w: Wall, s0: number, s1: number, hz: (s: number) => number, n: number) {
  for (let i = 0; i < n; i++) { const s = w.rr(s0, s1), r = w.rr(0.1, 0.26); const c = M(0x5a7a58, 0x74906a, w.r()); w.blob(s, hz(s) + r * 0.2, r * 1.2, r * w.rr(0.6, 1.1), c, w.q === 2 ? (x, y) => (y < hz(x) ? 0x5e7c50 : M(0x58765a, w.bg(x, y), 0.35)) : 0x58765a, 6, 0, 0.35, 0.2, 0.3); }
}

function front(w: Wall, c: number, dw: number, dh: number) {
  const L = w.L, H = w.H, q = w.q, cell = [1.2, 0.55, 0.3][q];
  const A = c - 1.85, Z = c + 3.95, T = H + 0.02;
  const hz = (s: number) => 1.5 + 0.1 * sin(s * 1.3 + 1) + (s > c ? -0.1 : 0);
  w.bg = (s, y) => sky(s, y, H);
  const lo = () => 1.2, hi = (s: number) => w.top(s);
  w.field(0, A, lo, hi, w.bg, cell, w.n(7, 4, 1));
  w.field(Z, L, lo, hi, w.bg, cell, w.n(6, 3, 1));
  w.field(A, c, () => T, hi, w.bg, cell, w.n(3, 2, 1));
  w.field(c, Z, () => T, hi, w.bg, cell, w.n(3, 2, 1));
  w.up();
  clouds(w, 0.8, 2.15, 0.6, w.n(10, 4)); clouds(w, 2.5, 2.6, 0.7, w.n(12, 5)); clouds(w, 3.3, 3.5, 0.4, w.n(5, 2)); clouds(w, 9.5, 1.95, 0.4, w.n(6, 3));
  w.up();
  const g: Field = (s, y) => meadow(s, y, 1.6);
  for (const [a, b] of [[0, A], [Z, L]]) w.field(a, b, () => -0.5, hz, g, cell, w.n(7, 4, 1));
  w.up();
  treeline(w, 0.15, A - 0.15, hz, w.n(14, 6)); treeline(w, Z + 0.1, L - 0.1, hz, w.n(5, 2));
  w.up();
  w.line([1.7, 1.45, 1.8, 1.36, 1.98, 1.22, 2.08, 1.05, 2.1, 0.85, 2.05, 0.6], 0.06, 0.42, 0x9a8468, 0xbcaa8a);
  if (q) { w.up(); w.line([1.82, 1.42, 1.98, 1.34, 2.16, 1.2, 2.3, 1.02, 2.36, 0.8, 2.34, 0.6], 0.06, 0.2, 0x5a5a40, 0x3e5a30); }
  w.up();
  dabs(w, 0.1, A - 0.2, 0.1, 1.4, w.n(70, 20), 0.2, 1.4, 0.7, 0.13, g);
  dabs(w, Z + 0.1, L - 0.1, 0.1, 1.3, w.n(24, 8), 0.2, 1.5, 0.5, 0.13, g);
  w.up();
  swell(w, 0, A, (s) => 0.75 - 0.12 * s + 0.1 * sin(s * 3), 0x7e9650, 0x3a562c);
  w.up();
  hive(w, 1.2, 0.5, 0.72, 0.45, 3, 0.42, 0.12);
  w.up();
  swell(w, 0, A, (s) => 0.42 + 0.3 * sm(1.2, 2.3, s) - 0.15 * sm(2.4, 3.2, s) + 0.05 * sin(s * 7), 0x88a058, 0x3e5a2e);
  hive(w, L - 0.12, 1.3, 0.3, 0.1, 2, 0.27, 0.04);
  w.up();
  grass(w, L - 0.5, L - 0.05, 1.15, 0.35, w.n(10, 4));
  w.up();
  bee(w, 0.85, 1.93, 0.17, 0.3, 0xa9c4d6); bee(w, 1.98, 1.85, 0.3, 1.0, 0xa0bccf);

  const lit = 0xd6c29a, dim = 0xae9c7c;
  const body: Field = (s, y) => K(s < c ? M(dim, 0xbcaa88, sm(A, c, s)) : M(0xccb890, 0xdcc8a0, sm(0, T, y)), 0.95 + 0.1 * noise(s * 2, y * 2));
  const d0 = c - dw / 2, d1 = c + dw / 2, bc = [3, 0.9, 0.5][q];
  w.field(A, d0, () => -0.5, () => T, body, bc);
  w.field(d0, c - 0.001, () => dh, () => T, body, bc, 1);
  w.field(c + 0.001, d1, () => dh, () => T, body, bc, 1);
  w.field(d1, Z, () => -0.5, () => T, body, bc);
  w.up();
  if (q) {
    for (let i = 1; i < 7; i++) { const y = i * 0.4, x = A + (i % 2 ? 0.3 : 0.18); w.box(A, y, x, y + 0.018, 0x9c8c70); w.box(x, y, x + 0.018, min(T, y + 0.4), 0x9c8c70); }
    dabs(w, d1 + 0.2, Z - 0.4, 1.2, T - 0.2, w.n(30, 0), 0.4, 0.1, 0.3, 0.06, body);
    dabs(w, A + 0.1, d0 - 0.4, 0.6, T - 0.2, w.n(10, 0), 0.35, 0.1, 0.3, 0.06, body);
    w.up();
  }

  const pl = A - 0.05, pr = Z + 0.08, pk = w.top(c) - 0.03, th = 0.42, e0 = T + 0.04;
  const under = (s: number) => (s < c ? e0 + ((pk - th - e0) * (s - pl)) / (c - pl) : e0 + ((pk - th - e0) * (pr - s)) / (pr - c));
  const ia = A + 0.2, iz = Z - 0.2, room = pk - th - T;
  w.quad(ia, T, 0x6e5444, c, T, 0x6a5040, c, under(c) + 0.05, 0x4a3830, ia, under(ia) + 0.05, 0x5a4438);
  w.quad(c, T, 0x6a5040, iz, T, 0x5a4438, iz, under(iz) + 0.05, 0x4a3830, c, under(c) + 0.05, 0x4a3830);
  w.up();
  const combTop = (s: number) => max(T, min(under(s) - 0.14, T + room * 0.85));
  w.quad(ia + 0.05, T, 0xb8a482, c, T, 0xc0ac8a, c, combTop(c), 0xccb898, ia + 0.05, combTop(ia + 0.05), 0xb09c7a);
  w.quad(c, T, 0xa89270, iz, T, 0x9a8464, iz, combTop(iz), 0xa89270, c, combTop(c), 0xb8a280);
  w.up();
  if (q) {
    const R = q === 2 ? 0.14 : 0.2;
    for (let j = 0; j < 9; j++) for (let i = 0; i < 30; i++) {
      const s = ia + 0.17 + i * R * 1.75 + (j % 2) * R * 0.87, y = T + 0.2 + j * R * 1.5;
      if (s > iz - 0.1 || y + R * 0.8 > combTop(s) || (s > c && q === 1)) continue;
      const k = w.rr(0.92, 1.08); w.blob(s, y, R * 0.9, R * 0.9, K(0xa89070, k), K(0x8c7658, k), 6, PI / 6, 0.06, 0.25, 0.25);
    }
    w.up();
    bee(w, c - 1.2, T + 0.4, 0.28, 2.0, 0xb09a78); bee(w, c - 0.7, T + 0.3, 0.25, 1.3, 0xb09a78); bee(w, c - 0.62, T + room * 0.6, 0.26, -1.9, 0xb09a78);
  }
  for (let i = 0, s = c + 0.02; i < 8 && s < iz - 0.2; i++) {
    const k = 1 - i * 0.07, fw = 0.22 * k, sw = 0.13 * k, top = min(under(s + fw + sw) - 0.03, T + room * 0.95 - i * 0.05);
    if (top < T + 0.15) break;
    w.side(s, T, s + sw, top - 0.03, 0x98a0a6, 0xb4b8b8);
    w.box(s + sw, T, s + sw + fw, top, 0xe2dccb, 0xd2ccba);
    s += fw + sw + 0.2 * k;
  }
  w.up();
  bee(w, c + 1.25, T + 0.32, 0.27, 0.15, 0xc8c0a8);
  w.box(A - 0.06, T - 0.1, c, T + 0.1, 0xa89878, 0xc0b090); w.box(c, T - 0.1, Z + 0.06, T + 0.1, 0xc8b896, 0xe4d6b6);
  w.quad(pl, e0, 0xa89878, c, pk - th, 0xb0a080, c, pk, 0xc4b494, pl, e0 + th * 0.9, 0xbcac8c);
  w.quad(c, pk - th, 0xc8b896, pr, e0, 0xc8b896, pr, e0 + th * 0.9, 0xe6dac0, c, pk, 0xe6dac0);
  w.up();
  if (q) {
    w.quad(c, pk - th, 0xa89878, pr, e0, 0xa89878, pr, e0 + 0.07, 0xd4c4a2, c, pk - th + 0.07, 0xd4c4a2);
    w.quad(pl, e0, 0x8a7a60, c, pk - th, 0x8a7a60, c, pk - th + 0.07, 0xb0a080, pl, e0 + 0.07, 0xb0a080);
    w.up();
  }

  const x0 = d1 + 0.13;
  const bed: Field = (s, y) => M(M(0x2c4426, 0x5e7a40, sm(0, 0.8, y)), 0x84944e, noise(s * 3, y * 3) * 0.3);
  const ragged = (h: number, k: number) => (s: number) => h + 0.3 * noise(s * 5, k) + (q ? 0.12 * hash(Math.round(s * 20), k) : 0);
  w.field(x0, Z, () => -0.5, ragged(0.5, 3), bed, [1, 0.3, 0.15][q], w.n(2, 1, 1));
  w.field(A, d0 - 0.13, () => -0.5, ragged(0.15, 8), bed, [1, 0.3, 0.15][q], 1);
  w.up();
  grass(w, A - 0.1, d0 - 0.3, 0.0, 0.8, w.n(30, 10));
  grass(w, x0 + 0.15, L - 0.2, 0.0, 1.3, w.n(90, 32), 0x3a5228, 0xa4a064);
  for (let i = 0; i < w.n(8, 3); i++) { const s = c + 2.0 + w.rr(0, 1.0), y = w.rr(1.95, 2.5); w.line([s - 0.25, 0.6, s - 0.15, 1.5, s, y], 0.025, 0.015, 0x6a7a40, 0x9a9a60); w.stroke(s, y - 0.05, 1.35, 0.22, 0.05, 0x6a5a38, 0x8a7a50, 0, 1); }
  w.up();
  leafy(w, c + 2.5, 0.45, 1.35, 0.42, w.n(70, 20));
  w.up();
  const suns = [[c + 3.1, 2.08, 0.36, 0.35], [c + 3.55, 2.0, 0.19, -0.3], [c + 3.65, 1.68, 0.25, 0.25]];
  const cones = [[c + 2.75, 1.68, 0.42, -0.15], [c + 2.25, 1.76, 0.52, -0.05], [c + 1.6, 1.82, 0.56, 0.12]];
  if (q) {
    for (const [s, y] of suns) stem(w, s, y, s - 0.1, w.n(8, 3), 0x4a6a34, 0.3);
    for (const [s, y] of cones) { stem(w, s, y, s + 0.05, w.n(7, 3), 0x4a6a34, 0.3); if (q === 2) stem(w, s + 0.25, y * 0.7, s + 0.2, 4, 0x56763a, 0.26); }
    w.up();
    for (let i = 0; i < w.n(16, 6); i++) { const s = w.rr(c + 2.6, c + 3.6), y = w.rr(0.25, 0.7); w.blob(s, y, 0.045, 0.04, 0x8e80b4, 0x64588e, 5); }
    for (let i = 0; i < w.n(9, 5); i++) { const s = w.rr(Z + 0.2, L - 0.15), y = w.rr(0.3, 0.95); w.stroke(s, y - 0.25, 1.57, 0.25, 0.025, 0x3a5a2a, 0x6a8a44, 0, 1); w.blob(s, y, 0.055, 0.065, 0xd4cc90, 0xa8a468, 6); }
    w.up();
  }
  for (const [s, y, r, a] of suns) sun(w, s, y, r, a, 0.68);
  for (const [s, y, r, a] of cones) cone(w, s, y, r, a);
  sun(w, c + 2.1, 0.95, 0.5, 0.1, 0.95, 13);
  bee(w, c + 2.22, 0.82, 0.3, 2.2, 0xc0a050);
  bee(w, c + 1.55, 2.12, 0.3, 0.1, lit);
  fly(w, Z, 2.4, 0.6, 0.35, 'swallow', 0.85);
}


function north(w: Wall) {
  const L = w.L, H = w.H, q = w.q, cell = [2.2, 1.3, 0.5][q];
  const dusk = (s: number) => sm(13.6, 15, s);
  const hz = (s: number) => 1.72 + 0.1 * sin(s * 0.9) + 0.2 * sm(13, 16, s);
  w.bg = (s, y) => M(sky(s + 20, y, H), M(M(0xc88058, 0x3a5c9c, sm(1.95, 2.3, y)), 0x1e2c60, sm(2.3, H, y)), dusk(s));
  w.field(0, L, () => 1.5, () => H, w.bg, cell * 1.2, w.n(4, 2, 1));
  w.up();
  for (const s of [1.2, 4.8, 7.4, 11]) clouds(w, s, 2.35, 0.9, w.n(7, 3));
  w.blob(17.8, 2.6, 0.12, 0.12, 0xf0ecd8, 0xd8d8c8, 8, 0, 0);
  w.up();
  const g: Field = (s, y) => M(meadow(s + 40, y, 1.8), M(0x2e3226, 0x6a5a44, cl(fbm(s * 1.5, y * 2) * 0.8 + y * 0.15)), dusk(s));
  w.field(0, L, () => -0.5, hz, g, cell, w.n(5, 3, 1));
  w.up();
  treeline(w, 0.3, 13.4, hz, w.n(34, 12));
  w.up();
  dabs(w, 0.1, 13.5, 0.1, 1.6, w.n(100, 30), 0.3, 1.3, 0.7, 0.14, g);
  w.up();
  swell(w, 0, 4.2, (s) => (0.7 + 0.25 * sin(s * 1.4)) * sm(4.2, 3.2, s), 0x7e9650, 0x34502a);
  w.up();
  const lane: Field = (s, y) => M(0x7e6a54, 0xb09c80, cl(fbm(s * 2, y * 4) * 1.3 - 0.1));
  const edgeL = (y: number) => 3.6 + 0.7 * sm(0, 1.6, y), edgeR = (y: number) => 7.6 - 3.0 * sm(0.3, 1.65, y);
  const rows = w.n(6, 4, 2), cols = w.n(8, 4, 1), b = w.m.nv;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const y = -0.4 + (2.05 * j) / rows, s = edgeL(y) + ((edgeR(y) - edgeL(y)) * i) / cols;
    w.v(s, y, lane(s, y));
    if (i && j) { const p = b + j * (cols + 1) + i; w.m.q(p - cols - 2, p - cols - 1, p, p - 1); }
  }
  w.up();
  if (q) {
    w.line([5.6, -0.1, 5.35, 0.5, 5.0, 1.0, 4.7, 1.35, 4.5, 1.6], 0.2, 0.04, 0x7a7450, 0x94846a);
    for (let i = 0; i < w.n(40, 12); i++) { const y = w.rr(0, 1.3), s = w.rr(edgeL(y) + 0.1, edgeR(y) - 0.4); w.stroke(s, y, w.rr(-0.3, 0.2), 0.35 * (1.4 - y), 0.06, K(lane(s, y), 0.82), lane(s, y), 0, 1); }
  }
  w.field(10.6, 13.7, () => 0.4, (s) => 1.5 + 0.08 * sin(s * 2), (s, y) => M(0x2f6680, 0x5a94aa, cl(sm(0.6, 1.5, y) + (noise(s * 2, y * 8) - 0.5) * 0.3)), cell, w.n(3, 2, 1));
  w.up();
  const bank = (s: number) => (s < 11 ? 0.6 + 1.4 * sm(11, 9.2, s) * sm(8.2, 9.1, s) : 0.6 + 0.95 * sm(12.6, 13.7, s)) + 0.08 * sin(s * 5);
  w.field(8.2, 13.7, () => -0.5, bank, (s, y) => M(0x6e5a44, 0xa8947a, cl(fbm(s * 2.5, y * 3) + (y - bank(s) + 0.5) * 0.4)), cell * 0.8, w.n(3, 2, 1));
  w.up();
  for (let i = 0; i < w.n(14, 5); i++) { const s = w.rr(11.4, 13.0), y = w.rr(0.85, 1.4); w.stroke(s, y, 0, 0.4, 0.04, 0x8ab4c4, 0x4a8098, 0, 1); }
  for (let i = 0; i < w.n(16, 5); i++) { const s = w.rr(9, 13.3), y = w.rr(0.1, bank(s) - 0.1); w.stroke(s, y, w.rr(-0.6, 0.1), 0.4, 0.08, 0x6a5644, 0x9a866c, 0.2, 1); }
  for (const [s, y, t, r] of [[8.4, 1.3, H, 0.3], [6.9, 1.2, 2.5, 0.16], [5.7, 1.4, 2.35, 0.11], [4.95, 1.55, 2.25, 0.08], [4.5, 1.62, 2.15, 0.06]]) {
    if (!q && r < 0.15) continue;
    w.side(s - r / 2, y, s + r / 2, t, 0x4a4440, 0x8a8078);
  }
  if (q) for (const d of [0.15, 0.5]) w.line([4.5, 2.15 - d * 0.4, 5.7, 2.35 - d * 0.6, 6.9, 2.5 - d * 0.8, 8.4, 2.75 - d], 0.015, 0.025, 0x5a5a58);
  w.up();
  w.box(0, 1.3, 0.45, 1.84, 0xcfc0a0, 0xe4d8bc);
  w.side(0.62, 0.8, 0.92, 1.3, 0xc0c4c8, 0x5a6068); w.fan([0.62, 1.3, 0.92, 1.3, 0.7, 1.55], 0x9aa0a8);
  if (q) w.box(0.95, 0.85, 1.12, 1.25, 0x5a3a2a, 0x8a5a40);
  w.box(1.8, 2.25, 2.1, 2.42, 0x7a3a2c, 0x9a4a38);
  w.up();
  hive(w, 2.3, 0.85, 0.85, 0.55, 3, 0.46, 0.1);
  w.side(3.55, 0.6, 3.72, 2.1, 0x4a4038, 0x7a6a5a);
  w.box(3.15, 2.1, 4.05, 2.5, 0x6a747e, 0x8a949c);
  w.fan([3.6, 2.5, 4.05, 2.5, 3.95, 2.64, 3.3, 2.6, 3.15, 2.5], 0x98a2aa);
  w.up();
  w.box(4.0, 2.1, 4.2, 2.55, 0x3a4048, 0x5a626a);
  if (q) { w.quad(4.05, 2.12, 0x8a949c, 4.3, 1.8, 0x7a848c, 4.36, 1.86, 0x9aa4ac, 4.15, 2.15, 0x9aa4ac); w.box(3.75, 2.3, 3.79, 2.78, 0xa02a24); w.box(3.68, 2.7, 3.8, 2.8, 0xb0302a); }
  grass(w, 1.3, 3.8, 0.5, 0.55, w.n(24, 8));
  w.up();
  bee(w, 1.0, 2.15, 0.26, 2.3, 0x9ab8d0);
  fly(w, 4.6, 1.05, 0.3, -0.2, 'sulphur', 0.7);
  swell(w, 6.3, 10.6, (s) => 0.9 * sm(6.3, 7.3, s) * sm(10.6, 9.6, s) + 0.1 * noise(s * 4, 1), 0x4e6e38, 0x2a4024);
  w.up();
  for (let i = 0; i < w.n(24, 10); i++) { const s = w.rr(6.8, 8.6); w.stroke(s, 0, 1.57 + w.rr(-0.35, 0.35), w.rr(1.0, 2.3), 0.07, 0x2c4426, 0x6a8a4a, w.rr(-0.4, 0.4), 2); }
  for (let i = 0; i < w.n(10, 5); i++) { const s = w.rr(10.8, 11.8); w.stroke(s, 0.7, 1.57 + w.rr(-0.2, 0.2), w.rr(0.7, 1.3), 0.05, 0x3a5228, 0x7a8a4a, 0.1, 1); }
  leafy(w, 8.5, 0.4, 2.0, 0.35, w.n(40, 12));
  w.up();
  if (q) { stem(w, 9.8, 1.75, 9.7, w.n(5, 2)); stem(w, 10.3, 1.1, 10.1, w.n(3, 2)); for (let i = 0; i < w.n(16, 6); i++) w.blob(8.85 + w.rr(-0.18, 0.18), w.rr(1.6, 2.1), 0.08, 0.07, 0x9a90c8, 0x6a68a0, 5); w.up(); }
  lily(w, 9.8, 1.75, 0.32, 0.3); lily(w, 10.3, 1.1, 0.34, 0.8);
  iris(w, 6.8, 0.85, 0.36); iris(w, 8.6, 0.85, 0.38); iris(w, 7.65, 1.2, 0.62);
  fly(w, 8.55, 1.6, 0.62, -0.45, 'monarch', 0.8);
  if (q) {
    w.blob(10.6, 2.3, 0.16, 0.08, 0x5a7a50, 0x3a4a38, 6, -0.5, 0); w.petal(10.6, 2.32, 1.9, 0.3, 0.12, 0x6a6a60, 0x9a9a90, 0xb0b0a8); w.stroke(10.48, 2.38, 2.9, 0.2, 0.03, 0x2a2a2a, 0x2a2a2a, 0, 1); w.up();
  }
  for (let i = 0; i < w.n(8, 4, 2); i++) { const s = 16.2 + i * (3 / w.n(8, 4, 2)); w.blob(s, hz(s) + 0.05, 0.5, 0.28, 0x2c3446, 0x3a3c4c, 6); }
  w.up();
  w.field(15.0, 15.9, () => 0.3, () => 2.3, (s, y) => M(0x3a2e2e, 0x6e564c, cl((s - 15) / 0.9 + (noise(s * 9, y * 2) - 0.5) * 0.4)), 0.3, w.n(4, 2, 1));
  w.line([15.3, 2.1, 15.0, 2.5, 14.8, H], 0.45, 0.25, 0x4a3a38); w.line([15.6, 2.1, 16.1, 2.5, 16.5, H], 0.45, 0.25, 0x5e4a44);
  w.up();
  dabs(w, 14.8, L - 0.3, 0.1, 1.7, w.n(40, 12), 0.3, 1.2, 0.8, 0.2, g);
  leafy(w, 17, 0.5, 2.2, 0.45, w.n(30, 8), 0x1e2a20, 0x50603e);
  w.up();
  if (q) {
    for (const [s, y] of [[15.5, 1.6], [15.75, 1.4], [16.6, 0.9], [18.1, 1.75], [18.3, 1.6]]) { stem(w, s, y, s, 2, 0x3a4a30); w.up(); for (let i = 0; i < 5; i++) w.petal(s, y, (i / 5) * TAU + s, w.rr(0.12, 0.18), 0.09, 0x6a6a74, 0xa4a4a4, 0xbcbcb4, 0.3); }
    w.up();
    w.blob(18.4, 1.45, 0.12, 0.2, 0x8a7a60, 0x4a4034, 6);
  }
  w.box(13.55, -0.5, 14.65, 2.5, 0xa8acb0, 0xb8bcc0);
  w.up(); w.box(13.63, -0.5, 14.57, 2.42, 0xc8cacc, 0xd6d8da);
  if (q) { w.up(); w.box(14.35, 1.0, 14.5, 1.05, 0x6a6e72); }
}

function clearLantern(k: MassSite) {
  const d = k.doors[0];
  if (!d) return;
  const e = d.wall.e, m = k.m, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const inside = (i: number) => {
    const x = m.f[i * 10] - e.a[0], z = m.f[i * 10 + 2] - e.a[1], Y = m.f[i * 10 + 1], o = x * e.nx + z * e.nz;
    return abs(x * e.tx + z * e.tz - s) < 0.11 && Y > y - 0.01 && Y < y + 0.37 && o > -0.01 && o < 0.26;
  };
  for (let i = 0; i < m.ni; i += 3) if (inside(m.idx[i]) && inside(m.idx[i + 1]) && inside(m.idx[i + 2])) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
}

export default {
  id: 'osm:way/605445344',
  draw(k) {
    if (k.index !== 0) return;
    const R = k.detail.roof, x = 1081, z = 2250.45, y = R.heightAt(x, z);
    k.m.paint({ s: SURF.metal, c: 0x9a9c9c }).cyl(x, y - 0.3, z, 0.45, 0.45, 1.2, k.lod ? 6 : 12);
    if (k.lod === 2) return;
    const d = k.doors[0];
    if (!k.lod) {
      k.m.cyl(x, y + 0.1, z, 0.6, 0.5, 0.2, 12); k.m.cyl(x, y + 0.9, z, 0.5, 0.3, 0.12, 12);
      clearLantern(k);
      if (d) {
        const e = d.wall.e, t = k.mass.y1 + 0.85;
        k.m.paint({ s: SURF.metal, c: 0xb8babc }).ebox(e, d.s - 0.2, d.s + 0.2, t, t + 0.2, 0, 0.25);
        k.m.paint({ s: SURF.lamp, c: 0xffe8c8 }).ebox(e, d.s - 0.15, d.s + 0.15, t - 0.03, t, 0.08, 0.22);
      }
    }
    const q = k.lod ? 0 : k.m.facade?.closest ? 2 : 1;
    for (const w of k.detail.walls) {
      const east = w.e.nx > 0.9;
      if (!east && w.e.nz > -0.9) continue;
      const p = new Wall(k, w.e, q, east ? R.top - R.eave : 0);
      p.begin();
      if (east) front(p, d?.s ?? w.e.len / 2, d?.w ?? 1.8, d?.h ?? 2.3); else north(p);
      p.end();
    }
  },
} satisfies Site;
