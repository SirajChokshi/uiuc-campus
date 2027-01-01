import type { KitWall } from '../realism/mf-site-kit.ts';
import { emit, frameOf, type Pen } from '../realism/mf-craft-entry2-core.ts';
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { allDay } from '../realism/mf-craft-lights2.ts';
import { B, L, R, hash, paint, type Brush } from '../realism/mf-parts-core.ts';
import { SURF, shade, type Surf } from './_api.ts';

export const TIMBER = paint(0xb47a3e, SURF.wood);
type Hole = [number, number, number, number];

export const joinery = (w: KitWall, draw: (g: Pen) => void) => emit(frameOf(w), undefined, draw);

export function grain(g: Pen, dir: 1 | 2 | 3, k = 1, sf: Surf = TIMBER) {
  g.wood({ c: k === 1 ? sf.c : shade(sf.c, k), s: SURF.wood }, dir);
  g.m.style = FINISH.stain;
  return g;
}

function clearAt(a: number, b: number, y0: number, y1: number, holes: Hole[]): [number, number][] {
  const out: [number, number][] = [];
  let t = a;
  for (const h of holes) {
    if (h[3] <= y0 || h[2] >= y1 || h[1] <= t || h[0] >= b) continue;
    if (h[0] > t + 0.02) out.push([t, h[0]]);
    t = Math.max(t, h[1]);
  }
  if (b > t + 0.02) out.push([t, b]);
  return out;
}

export function planks(g: Brush, sf: Surf, a: number, b: number, y0: number, y1: number, n: number, holes: Hole[], o = 0.012) {
  if (g.lod > 1) return;
  const hs = [...holes].sort((p, q) => p[0] - q[0]), c = (y1 - y0) / n, j = g.hi ? 0.012 : 0.03;
  for (let i = 0; i < n; i++) {
    const lo = y0 + i * c, hi = lo + c, row = Math.round(lo * 10);
    if (i) {
      g.use(sf, g.hi ? 0.65 : 0.78);
      for (const [p, q] of clearAt(a, b, lo - j, lo + j, hs)) g.front(p, q, lo - j, lo + j, o);
    }
    if (!g.hi) continue;
    let s = a - hash(row, 1) * 4;
    for (let m = 0; s < b; m++) {
      const len = 3.2 + hash(row, m + 2) * 3, p0 = Math.max(a, s), p1 = Math.min(b, s + len);
      s += len;
      if (p1 - p0 < 0.05) continue;
      const tone = hash(row, m + 40);
      if (tone < 0.45) {
        g.use(sf, tone < 0.22 ? 0.95 : 1.05);
        for (const [p, q] of clearAt(p0, p1, lo, hi, hs)) g.front(p, q, lo + j, hi - j, o - 0.004);
      }
      if (p1 < b - 0.3 && !hs.some((h) => h[2] < hi && h[3] > lo && p1 > h[0] - 0.3 && p1 < h[1] + 0.3)) g.use(sf, 0.7).front(p1 - 0.008, p1 + 0.008, lo + j, hi - j, o);
    }
  }
}

export function glulam(g: Pen, a: number, b: number, y0: number, y1: number, o0: number, o1: number, up: boolean, sides = L | R | B, back = false) {
  grain(g, up ? 2 : 1);
  if (back) g.cube(a, b, y0, y1, o0, o1, 0.012, sides); else g.box(a, b, y0, y1, o0, o1, 0.012, sides);
  if (!g.hi) return;
  const span = up ? b - a : y1 - y0, n = Math.max(2, Math.round(span / (g.close ? 0.1 : 0.2)));
  for (let i = 0; i < n; i++) {
    const u = (up ? a : y0) + (span * i) / n, v = u + span / n, k = 0.94 + hash(a + i, y0) * 0.11;
    grain(g, up ? 2 : 1, k);
    if (up) g.front(u + 0.006, v - 0.006, y0, y1, o1 + 0.004);
    else g.front(a, b, u + 0.006, v - 0.006, o1 + 0.004);
    if (g.close && up) for (const [x, d, f] of [[a - 0.004, -1, L], [b + 0.004, 1, R]]) if (sides & f) {
      const p = o0 + ((o1 - o0) * i) / n, q = p + (o1 - o0) / n;
      g.side(x, y0, y1, p + 0.006, q - 0.006, d);
    }
  }
}

export function boarding(g: Pen, a: number, b: number, y0: number, y1: number, holes: Hole[] = [], o = 0.03) {
  const hs = [...holes].sort((p, q) => p[0] - q[0]);
  const cuts = [y0, ...hs.flatMap((h) => [h[2], h[3]]).filter((y) => y > y0 && y < y1), y1].sort((p, q) => p - q);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const lo = cuts[i], hi = cuts[i + 1];
    if (hi - lo < 0.01) continue;
    for (const [p, q] of clearAt(a, b, lo, hi, hs)) {
      g.boards(TIMBER, 1).front(p, q, lo, hi, o);
    }
  }
}

export function can(g: Pen, s: number, y: number, o: number, r = 0.1) {
  if (!g.hi) return;
  const n = g.close ? 12 : 8;
  g.use(paint(0x55585a, SURF.metal)).lathe(s, o, [[r, y - 0.012], [r * 1.35, y - 0.012]], n);
  allDay(g.m, 0xffe6c0, 1.5);
  g.lathe(s, o, [[0, y - 0.016], [r, y - 0.016]], n);
  g.m.style = 0;
}

export function stained(g: Brush, sf: Surf, a: number, b: number, lo: (s: number) => number, hi: (s: number) => number, o: number, k = 1, step = 0.16, seed = 0) {
  const n = Math.max(1, Math.round((b - a) / step)), rows = [0, 0.35, 0.85, 1], R = rows.length, i0 = g.m.nv;
  const dirt = (c: number, t: number) => {
    const f = (sh: number, w: number) => Math.max(0, Math.min(255, Math.round(((c >> sh) & 255) * (1 - t * w)))) << sh;
    return f(16, 1) | f(8, 1.02) | f(0, 1.1);
  };
  for (let i = 0; i <= n; i++) {
    const s = a + ((b - a) * i) / n, y0 = lo(s), y1 = hi(s), q = Math.round(s / step);
    const broad = 0.5 + 0.5 * Math.sin(s * 1.7 + seed) * Math.sin(s * 0.63 + seed * 2.1);
    const drip = hash(q, seed + 3), reach = 0.25 + hash(q, seed + 11) * 0.6;
    const dark = Math.min(0.6, k * (0.1 + 0.32 * broad) * (0.35 + 1.1 * drip * drip + (drip > 0.8 ? 0.5 : 0)));
    for (const t of rows) {
      const down = 1 - t, run = t === 1 ? dark * 0.45 : dark * Math.max(0, 1 - down / reach);
      const foot = k * 0.22 * Math.max(0, 1 - t / 0.35) * (0.6 + 0.8 * hash(Math.round(s * 1.5), seed + 5));
      g.paint(dirt(sf.c, Math.min(0.65, run + foot + k * 0.05 * broad)), sf.s);
      g.v(s, y0 + (y1 - y0) * t, o, 0, 0, 1);
    }
    if (i) for (let r = 0; r < R - 1; r++) { const p = i0 + (i - 1) * R + r; g.m.q(p, p + R, p + R + 1, p + 1); }
  }
  g.use(sf);
}
