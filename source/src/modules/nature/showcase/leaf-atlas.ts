
import type { Cells, Rect } from '../realism/planting-grow.ts';
import { rngFrom } from '../site.ts';

type V = [number, number, number];
interface Map2 { w: number; data: Uint8Array }

const TOP = 0.875, SIDE = 0.125, PAD = 0.004;
const NAMES = ['fine_grass', 'fine_plume', 'lily', 'hostas', 'straps', 'posy', 'truss', 'fronds', 'sheaf', 'pied_ivy', 'tassel', 'tassel_b'];
const slot = (k: number): [number, number, number] => (k < 8 ? [k * SIDE, TOP, SIDE] : k < 10 ? [0.25 + (k - 8) * SIDE, 0.375, SIDE] : [0.625 + (k - 10) * SIDE / 2, 0.8125, SIDE / 2]);
export const LILY_LUM = 0.41;
export const TRUSS_LUM = 0.4;

export function withPainted(cells: Cells): Cells {
  const out: Cells = Object.create(cells);
  NAMES.forEach((n, i) => { const [x, y, s] = slot(i); out[n] = [x + PAD, y + PAD, x + s - PAD, y + s - PAD]; });
  return out;
}

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const GAMMA = Uint8Array.from({ length: 4097 }, (_, i) => Math.round((i / 4096) ** (1 / 2.2) * 255));
const byte = (v: number) => GAMMA[(clamp(v) * 4096) | 0];
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];

class Tile {
  n: number; rgb: Float32Array; a: Float32Array; det: Float32Array; r: () => number;
  constructor(n: number, seed: number) {
    this.n = n; this.r = rngFrom(seed);
    this.rgb = new Float32Array(n * n * 3); this.a = new Float32Array(n * n); this.det = new Float32Array(n * n * 3);
  }
  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  set(x: number, y: number, c: V, nx = 0, ny = 0, mask = 0) {
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return;
    const i = y * this.n + x;
    this.a[i] = 1;
    this.rgb[i * 3] = c[0]; this.rgb[i * 3 + 1] = c[1]; this.rgb[i * 3 + 2] = c[2];
    this.det[i * 3] = nx; this.det[i * 3 + 1] = ny; this.det[i * 3 + 2] = mask;
  }
  each(x0: number, y0: number, x1: number, y1: number, f: (x: number, y: number, i: number, j: number) => void) {
    const n = this.n;
    for (let j = Math.max(0, Math.floor(y0 * n)); j < Math.min(n, Math.ceil(y1 * n)); j++)
      for (let i = Math.max(0, Math.floor(x0 * n)); i < Math.min(n, Math.ceil(x1 * n)); i++) f((i + 0.5) / n, (j + 0.5) / n, i, j);
  }
  stroke(a: number[], m: number[], b: number[], w: (t: number) => number, c: (t: number, s: number) => V, mask = 0) {
    const n = this.n, steps = Math.ceil((Math.hypot(m[0] - a[0], m[1] - a[1]) + Math.hypot(b[0] - m[0], b[1] - m[1])) * n);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, q = 1 - t;
      const x = q * q * a[0] + 2 * q * t * m[0] + t * t * b[0], y = q * q * a[1] + 2 * q * t * m[1] + t * t * b[1];
      let dx = q * (m[0] - a[0]) + t * (b[0] - m[0]), dy = q * (m[1] - a[1]) + t * (b[1] - m[1]);
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const half = Math.max(w(t) * n, 0.6), reach = Math.floor(half / 0.8);
      for (let m = -reach; m <= reach; m++) {
        const s = m * 0.8, e = s / half;
        this.set(Math.floor(x * n - dy * s), Math.floor(y * n + dx * s), c(t, e), -dy * e * 0.5, dx * e * 0.5, mask);
      }
    }
  }
}

function grass(T: Tile) {
  for (let i = 0; i < 64; i++) {
    const x = T.u(0.25, 0.75), top = T.u(0.02, 0.5), lean = (x - 0.5) * 0.6 + T.u(-0.1, 0.1), w = T.u(0.008, 0.013);
    const k = 0.6 + (i / 64) * 0.7 + T.u(-0.1, 0.1), warm = T.u(0.85, 1.2);
    const c: V = [0.045 * warm * k, 0.08 * k, 0.028 * k];
    T.stroke([x, 1], [x + lean * 0.3, 0.5], [x + lean, top], (t) => w * (1 - t * t * 0.85), (t, s) => mul(c, (0.55 + 0.6 * t) * (1.1 - 0.25 * Math.abs(s))));
  }
}

function plumes(T: Tile) {
  for (let i = 0; i < 6; i++) {
    const x = 0.5 + (i - 2.5) * 0.05, tip = clamp(0.5 + (i - 2.5) * 0.14 + T.u(-0.04, 0.04), 0.08, 0.92), top = T.u(0.06, 0.4), neck = top + T.u(0.26, 0.34);
    const at = (y: number) => x + (tip - x) * (1 - y) ** 1.3, k = T.u(0.8, 1.15);
    T.stroke([x, 1], [at(0.6), 0.6], [at(neck - 0.1), neck - 0.1], () => 0.006, () => [0.16 * k, 0.14 * k, 0.06 * k]);
    const tan: V = mix([0.3, 0.21, 0.11], [0.25, 0.18, 0.12], T.u());
    for (let s = 0; s < 50; s++) {
      const t = s / 50, y = neck + (top - neck) * t, cx = at(y), half = 0.026 * Math.sin(Math.PI * (0.12 + t * 0.86)) + 0.004;
      const side = T.u(-1, 1), c = mul(tan, k * T.u(0.7, 1.25) * (0.8 + 0.3 * t));
      T.stroke([cx, y], [cx + side * half * 0.7, y - 0.02], [cx + side * half, y - 0.05], () => 0.008, () => c);
    }
  }
}

function lily(T: Tile) {
  for (const inner of [0, 1]) for (let p = 0; p < 3; p++) {
    const a = (p * 2 + inner) * (Math.PI / 3) + 0.3, ca = Math.cos(a), sa = Math.sin(a), W = inner ? 0.135 : 0.1, L = 0.48;
    const mx = 0.5 + ca * 0.24, my = 0.5 + sa * 0.24;
    T.each(mx - 0.28, my - 0.28, mx + 0.28, my + 0.28, (x, y, i, j) => {
      const dx = x - 0.5, dy = y - 0.5, t = (dx * ca + dy * sa) / L;
      if (t < 0 || t > 1) return;
      const s = (-dx * sa + dy * ca) / (W * Math.sin(Math.PI * t ** 0.8) ** 0.9 + 0.012);
      if (Math.abs(s) > 1) return;
      const vein = 0.93 + 0.07 * Math.sin(s * 14), rib = Math.abs(s) < 0.08 ? 1.12 : 1;
      const v = (0.62 - 0.24 * clamp(t * 1.6) + 0.08 * t) * vein * rib * (1 - 0.18 * s * s) * (inner ? 1 : 0.88);
      T.set(i, j, [v, v, v], -sa * s * 0.5, ca * s * 0.5, 1);
    });
  }
  for (let p = 0; p < 6; p++) {
    const a = p * 1.05 + 0.5, x = 0.5 + Math.cos(a) * 0.13, y = 0.5 + Math.sin(a) * 0.13;
    T.stroke([0.5, 0.5], [(0.5 + x) / 2, (0.5 + y) / 2], [x, y], (t) => (t > 0.85 ? 0.014 : 0.005), (t) => (t > 0.85 ? [0.12, 0.12, 0.12] : [0.7, 0.7, 0.7]), 1);
  }
}

function sampler(c: Map2, d: Map2, r: Rect) {
  return (u: number, v: number): [V, number, number, number] | null => {
    if (u < 0 || v < 0 || u >= 1 || v >= 1) return null;
    const U = r[0] + (r[2] - r[0]) * u, W = r[1] + (r[3] - r[1]) * v, i = (((W * c.w) | 0) * c.w + ((U * c.w) | 0)) * 4;
    if (c.data[i + 3] < 128) return null;
    const j = (((W * d.w) | 0) * d.w + ((U * d.w) | 0)) * 4;
    return [[LIN[c.data[i]], LIN[c.data[i + 1]], LIN[c.data[i + 2]]], d.data[j] / 127.5 - 1, d.data[j + 1] / 127.5 - 1, d.data[j + 2] / 255];
  };
}

function hostas(T: Tile, leaf: ReturnType<typeof sampler>) {
  const put = (cx: number, cy: number, a: number, L: number, k: number) => {
    const ca = Math.cos(a), sa = Math.sin(a), W = L * 0.68, mx = cx + ca * L / 2, my = cy + sa * L / 2, R = L * 0.62;
    T.each(mx - R, my - R, mx + R, my + R, (x, y, i, j) => {
      const dx = x - cx, dy = y - cy, t = (dx * ca + dy * sa) / L, s = (-dx * sa + dy * ca) / W + 0.5, q = leaf(s, 1 - t);
      if (q) T.set(i, j, mul(q[0], k * (0.6 + 0.5 * t)), q[1], q[2]);
    });
  };
  for (let ring = 0; ring < 3; ring++) for (const [cx, cy, ph] of [[0.5, 0.34, 0], [0.34, 0.62, 1], [0.66, 0.62, 2]]) {
    const n = 7 - ring;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + ph + ring * 0.5 + T.u(-0.2, 0.2), L = (0.3 - ring * 0.06) * T.u(0.85, 1.05);
      put(cx + Math.cos(a) * 0.03, cy + Math.sin(a) * 0.03, a, L, (0.6 + ring * 0.25) * T.u(0.9, 1.1));
    }
  }
}

function straps(T: Tile) {
  for (let i = 0; i < 44; i++) {
    const side = T.u(-1, 1), x = 0.5 + side * 0.2, reach = 0.5 + side * 0.48, high = 0.1 + Math.abs(side) * 0.3 + T.u(0, 0.2);
    const k = 0.6 + (i / 44) * 0.6, c: V = [0.075 * k * T.u(0.9, 1.15), 0.14 * k, 0.035 * k], w = T.u(0.014, 0.022);
    T.stroke([x, 1], [0.5 + side * 0.3, high], [reach, high + Math.abs(side) * 0.22], (t) => w * (1 - t ** 3 * 0.9), (t, s) => mul(c, (0.55 + 0.55 * t) * (Math.abs(s) < 0.15 ? 1.25 : 1 - 0.2 * Math.abs(s))));
  }
}

const lin = (h: number): V => [LIN[h >> 16], LIN[(h >> 8) & 255], LIN[h & 255]];
const POSY = [0xa02a28, 0xbc7090, 0xc4742c, 0xa02a28, 0xb4b2a8, 0xbc7090, 0x7a5ca8, 0xc8aa34].map(lin);

function posy(T: Tile, herb: ReturnType<typeof sampler>, flower: ReturnType<typeof sampler>) {
  for (const [x0, y0, w, h] of [[0.15, 0.15, 0.7, 0.6], [0.02, 0.4, 0.96, 0.58]]) T.each(x0, y0, x0 + w, y0 + h, (x, y, i, j) => { const q = herb((x - x0) / w, (y - y0) / h); if (q) T.set(i, j, q[0], q[1], q[2]); });
  for (let f = 0; f < 11; f++) {
    const a = f * 2.4, r = Math.sqrt((f + 0.5) / 11), cx = 0.5 + Math.cos(a) * r * 0.4, cy = 0.5 + Math.sin(a) * r * 0.32, R = T.u(0.075, 0.1), turn = T.u(0, 6.3);
    const c = mul(POSY[f % POSY.length], 1 / 0.467), ca = Math.cos(turn), sa = Math.sin(turn);
    T.each(cx - R, cy - R, cx + R, cy + R, (x, y, i, j) => {
      const dx = (x - cx) / R, dy = (y - cy) / R, q = flower((dx * ca + dy * sa) * 0.5 + 0.5, (dy * ca - dx * sa) * 0.5 + 0.5);
      if (!q) return;
      const l = q[0][1];
      T.set(i, j, Math.hypot(dx, dy) < 0.2 ? [0.45, 0.3, 0.04] : mul(c, l), q[1], q[2]);
    });
  }
}

function truss(T: Tile, herb: ReturnType<typeof sampler>) {
  for (const [x0, y0, w, h] of [[0.1, 0.2, 0.8, 0.5], [0.15, 0.4, 0.7, 0.45]]) T.each(x0, y0, x0 + w, y0 + h, (x, y, i, j) => { const q = herb((x - x0) / w, (y - y0) / h); if (q) T.set(i, j, mul(q[0], 0.8), q[1], q[2]); });
  const n = 13;
  for (let f = n - 1; f >= 0; f--) {
    const a = f * 2.4, r = Math.sqrt((f + 0.5) / n), cx = 0.5 + Math.cos(a) * r * 0.36, cy = 0.5 + Math.sin(a) * r * 0.36, R = T.u(0.11, 0.14), turn = T.u(0, 6.3), k = (1.15 - r * 0.35) * T.u(0.9, 1.1);
    T.each(cx - R, cy - R, cx + R, cy + R, (x, y, i, j) => {
      const dx = (x - cx) / R, dy = (y - cy) / R, d = Math.hypot(dx, dy), lobe = Math.cos(5 * (Math.atan2(dy, dx) + turn));
      const edge = 0.78 + 0.22 * Math.sign(lobe) * Math.abs(lobe) ** 0.6;
      if (d > edge) return;
      const v = TRUSS_LUM * k * (0.55 + 0.55 * clamp(d * 1.6)) * (0.92 + 0.1 * lobe) * (d > edge - 0.1 ? 0.85 : 1);
      T.set(i, j, [v, v, v], dx * 0.4, dy * 0.4, 1);
    });
  }
}

function fronds(T: Tile, fern: ReturnType<typeof sampler>) {
  for (let f = 0; f < 11; f++) {
    const a = f * 2.4, ca = Math.cos(a), sa = Math.sin(a), L = (f < 7 ? 0.48 : 0.34) * T.u(0.9, 1), W = L * 0.42, k = (f < 7 ? 0.8 : 1.1) * T.u(0.9, 1.1);
    T.each(0, 0, 1, 1, (x, y, i, j) => {
      const dx = x - 0.5, dy = y - 0.5, t = (dx * ca + dy * sa) / L, q = fern((-dx * sa + dy * ca) / W + 0.5, 1 - t);
      if (q) T.set(i, j, mul(q[0], k * (0.6 + 0.5 * t)), q[1], q[2]);
    });
  }
}

function sheaf(T: Tile) {
  const n = 44;
  for (let i = 0; i < n; i++) {
    const f = T.u(), x = 0.03 + f * 0.14, w = T.u(0.007, 0.012), k = 0.5 + (i / n) * 0.9 + T.u(-0.1, 0.1), dry = T.u() < 0.05;
    const c: V = dry ? [0.13 * k, 0.11 * k, 0.06 * k] : [0.062 * T.u(0.8, 1.25) * k, 0.105 * k, 0.034 * k];
    const reach = 0.25 + f * 0.72, high = T.u(0.75, 1.02) - f * 0.12;
    const tip = [reach, clamp(1 - high * (1 - 0.45 * f * f) + 0.02, 0.02, 0.9)], mid = [x + (reach - x) * 0.55, Math.max(-0.3, 1 - high * (0.7 + 0.65 * f))];
    T.stroke([x, 1], mid, tip, (t) => w * (1 - t ** 2 * 0.8), (t, s) => mul(c, (0.7 + 0.55 * t) * (1.1 - 0.25 * Math.abs(s))));
  }
}

function tassel(T: Tile) {
  const lean = T.u(0.1, 0.2), axis = (t: number) => [0.42 + lean * t * t, 1 - t * 0.95], silk: V = [0.4, 0.32, 0.22];
  T.stroke(axis(0), axis(0.4), axis(0.75), () => 0.012, () => [0.2, 0.17, 0.09]);
  for (let r = 0; r < 18; r++) {
    const t0 = 0.15 + (r / 18) * 0.5, side = (r % 2 ? 1 : -1) * T.u(0.3, 1), a = axis(t0), len = T.u(0.3, 0.45) * (1.15 - t0 * 0.6);
    const b = [clamp(a[0] + side * 0.36 + 0.08, 0.04, 0.96), Math.max(0.04, a[1] - len + Math.abs(side) * 0.08)];
    const m = [a[0] + side * 0.18, a[1] - len * 0.95], k = T.u(0.65, 1.25);
    const at = (t: number) => [0, 1].map((e) => (1 - t) ** 2 * a[e] + 2 * (1 - t) * t * m[e] + t * t * b[e]);
    T.stroke(a, m, b, (t) => 0.014 * (1 - t * 0.5), (t) => mul(silk, k * (0.75 + 0.35 * t)));
    for (let s = 0; s < 18; s++) {
      const t = 0.1 + (s / 18) * 0.88, p = at(t), q = [p[0] + side * 0.03 + T.u(-0.06, 0.06), p[1] - T.u(0.01, 0.05)], c = mul(silk, k * T.u(0.8, 1.3) * (0.8 + 0.3 * t));
      T.stroke(p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q, (u) => 0.011 * (1 - u * 0.4), () => c);
    }
  }
}

function piedIvy(T: Tile) {
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, d = 0.34 * Math.sqrt(1 - (i + 0.5) / n), cx = 0.5 + Math.cos(a) * d, cy = 0.5 + Math.sin(a) * d;
    const R = T.u(0.13, 0.16), turn = a + T.u(-0.8, 0.8), ca = Math.cos(turn), sa = Math.sin(turn), k = (0.6 + (i / n) * 0.5) * T.u(0.9, 1.1), ph = T.u(0, 6), rim = T.u(0.7, 0.85);
    T.each(cx - R, cy - R, cx + R, cy + R, (x, y, px, py) => {
      const dx = (x - cx) / R, dy = (y - cy) / R, u = dx * ca + dy * sa, v = -dx * sa + dy * ca, th = Math.atan2(v, u);
      const edge = 0.62 + 0.3 * Math.max(0, Math.cos(th * 5)) ** 1.5 * (u > -0.5 ? 1 : 0.4) + 0.1 * Math.cos(th);
      const e = Math.hypot(u, v) / edge;
      if (e > 1) return;
      const inner = rim + 0.1 * Math.sin(th * 7 + ph) + 0.05 * Math.sin(th * 17 - ph);
      const vein = Math.abs(Math.sin(th * 2.5)) < 0.08 ? 1.3 : 1;
      const c: V = e > inner ? [0.3, 0.32, 0.12] : e > inner - 0.08 ? [0.08, 0.14, 0.03] : mul([0.022, 0.065, 0.015], vein);
      T.set(px, py, mul(c, k), dx * 0.5, dy * 0.5);
    });
  }
}

export function paintAtlas(c: Map2, d: Map2, cells: Cells | undefined) {
  if (!cells?.hosta_b || !cells.herb_a || !cells.peri1 || !cells.fern_a || c.w < 256) return;
  if (Object.values(cells).some((r) => NAMES.some((_, k) => { const [x, y, s] = slot(k); return r[0] < x + s - 1e-3 && r[2] > x + 1e-3 && r[1] < y + s - 1e-3 && r[3] > y + 1e-3; }))) return;
  const jobs: ((T: Tile) => void)[] = [grass, plumes, lily, (T) => hostas(T, sampler(c, d, cells.hosta_b)), straps, (T) => posy(T, sampler(c, d, cells.herb_a), sampler(c, d, cells.peri1)), (T) => truss(T, sampler(c, d, cells.herb_a)), (T) => fronds(T, sampler(c, d, cells.fern_a)), sheaf, piedIvy, tassel, tassel];
  jobs.forEach((job, k) => {
    const [sx, sy, side] = slot(k), n = Math.round(c.w * (side - 2 * PAD));
    const T = new Tile(n, 977 + k * 31);
    job(T);
    const mean = [0, 0, 0];
    let cnt = 0;
    for (let i = 0; i < n * n; i++) if (T.a[i]) { cnt++; for (let e = 0; e < 3; e++) mean[e] += T.rgb[i * 3 + e]; }
    const fill = mean.map((v) => byte(v / (cnt || 1)));
    const x0 = Math.round(sx * c.w), y0 = Math.round(sy * c.w), full = Math.round(side * c.w), off = Math.round(PAD * c.w);
    for (let y = 0; y < full; y++) for (let x = 0; x < full; x++) {
      const o = ((y0 + y) * c.w + x0 + x) * 4, i = x - off, j = y - off, t = i >= 0 && j >= 0 && i < n && j < n ? j * n + i : -1, on = t >= 0 && T.a[t] > 0;
      for (let e = 0; e < 3; e++) c.data[o + e] = on ? byte(T.rgb[t * 3 + e]) : fill[e];
      c.data[o + 3] = on ? 255 : 0;
    }
    const dx0 = Math.round(sx * d.w), dy0 = Math.round(sy * d.w), df = Math.round(side * d.w), s = c.w / d.w;
    for (let y = 0; y < df; y++) for (let x = 0; x < df; x++) {
      const o = ((dy0 + y) * d.w + dx0 + x) * 4, i = clamp(Math.floor((x + 0.5) * s) - off, 0, n - 1), j = clamp(Math.floor((y + 0.5) * s) - off, 0, n - 1), t = (j * n + i) * 3;
      d.data[o] = Math.round(127.5 + clamp(T.det[t], -1, 1) * 127); d.data[o + 1] = Math.round(127.5 + clamp(T.det[t + 1], -1, 1) * 127); d.data[o + 2] = Math.round(T.det[t + 2] * 255);
    }
  });
}
