import { L, R, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import type { Surf } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';

export const TERRACE = 1.3;
export const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const rnd = (a: number, b = 0, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
const ch = (c: number, s: number, k: number) => Math.min(255, Math.max(0, Math.round(((c >> s) & 255) * k))) << s;
export const tint = (c: number, k: number, warm = 0) => ch(c, 16, k * (1 + warm)) | ch(c, 8, k) | ch(c, 0, k * (1 - warm * 1.4));

export function noise(x: number, y: number, seed = 0) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = rnd(i, j, seed), b = rnd(i + 1, j, seed), c = rnd(i, j + 1, seed), d = rnd(i + 1, j + 1, seed);
  return 2 * (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) - 1;
}

export interface Wear {
    top?: number;
    foot?: number;
    rise?: number;
    ao?: number; ao1?: number;
  seed?: number;
    step?: number;
}

export function worn(g: Brush, on: Surf, a: P2, b: P2, y0: number, y1: number, ns: number, no: number, w: Wear = {}) {
  const ds = b[0] - a[0], dO = b[1] - a[1], len = Math.hypot(ds, dO), h = y1 - y0, ao = w.ao ?? 1, ao1 = w.ao1 ?? ao;
  g.use(on);
  if (!g.close || len < 0.3 || h < 0.3) { g.quad([a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]], ns, 0, no, ao, ao1); return; }
  let nx = -dO / len, nz = ds / len;
  const flip = nx * ns + nz * no < 0;
  if (flip) { nx = -nx; nz = -nz; }
  const seed = w.seed ?? a[0] * 3.1 + a[1] * 1.7 + y0, top = w.top ?? 0.12, foot = w.foot ?? 0.1, rise = Math.min(w.rise ?? 0.4, h * 0.45);
  const n = Math.max(2, Math.round(len / (w.step ?? 0.7))), fall = Math.min(h * 0.45, 0.9);
  const ys = [y0, y0 + rise, y1 - fall, y1];
  const m = g.m, i0 = m.nv;
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = a[0] + ds * t, o = a[1] + dO * t, r = rnd(i, seed), q = rnd(i, seed, 2);
    const dirt = [foot * (0.6 + 0.8 * q), foot * 0.1 * q, top * (r > 0.6 ? 0.6 : 0.05), top * (0.5 + 0.8 * r)];
    for (let j = 0; j < 4; j++) {
      const y = ys[j], k = (y - y0) / h;
      m.col = tint(on.c, 1 - dirt[j], dirt[j] * 0.25);
      g.v(s, y, o, nx, 0, nz, ao + (ao1 - ao) * k, t * len + a[0], y + g.base);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const v = i0 + i * 4 + j;
    if (flip) m.q(v, v + 1, v + 5, v + 4); else m.q(v, v + 4, v + 5, v + 1);
  }
}

export function paving(g: Brush, on: Surf, s0: number, s1: number, o0: number, o1: number, y: number, step = 1.6) {
  g.use(on);
  if (!g.hi) { g.quad([s0, y, o1, s1, y, o1, s1, y, o0, s0, y, o0], 0, 1, 0); return; }
  const st = g.close ? step : step * 2.5, n = Math.max(1, Math.round((s1 - s0) / st)), k = Math.max(1, Math.round((o1 - o0) / st)), m = g.m, i0 = m.nv;
  for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, o = o0 + ((o1 - o0) * j) / k;
    const edge = Math.min(s - s0, s1 - s, o1 - o), rim = Math.max(0, 1 - edge / 1.5) * 0.08;
    m.col = tint(on.c, 1 + noise(s / 5, o / 5, 3) * 0.07 + noise(s / 1.7, o / 1.7, 9) * 0.04 - rim, noise(s / 7, o / 7, 5) * 0.02);
    g.v(s, y, o, 0, 1, 0, 1, s, o);
  }
  for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const v = i0 + j * (n + 1) + i; m.q(v, v + n + 1, v + n + 2, v + 1); }
}

const BRONZE = sf(0x3b332c, SURF.metal), LENS = sf(0xffd29a, SURF.lamp);

export function wallPack(g: Brush, s: number, y: number, o = 0) {
  const a = s - 0.16, b = s + 0.16;
  if (!g.close) {
    g.use(BRONZE).block(a, b, y + 0.02, y + 0.14, o, o + 0.2, 0, 1, L | R);
    g.use(LENS).front(a + 0.02, b - 0.02, y - 0.14, y + 0.02, o + 0.17);
    return;
  }
  g.use(BRONZE, 0.85).front(a - 0.03, b + 0.03, y - 0.2, y + 0.2, o + 0.01);
  g.use(BRONZE).cheek([[o, y + 0.03], [o + 0.23, y + 0.03], [o + 0.23, y + 0.08], [o + 0.1, y + 0.17], [o, y + 0.17]], a, b);
  g.use(LENS).cheek([[o, y - 0.15], [o + 0.12, y - 0.15], [o + 0.2, y - 0.06], [o + 0.2, y + 0.03], [o, y + 0.03]], a + 0.02, b - 0.02);
}
