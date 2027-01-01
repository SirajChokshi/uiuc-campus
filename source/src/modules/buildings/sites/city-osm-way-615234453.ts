import { SURF, at, type MassSite, type Site } from './_api.ts';

type Q = [number, number];
type Shape = [number, number, Q[]];

const rect = (u0: number, v0: number, u1: number, v1: number): Q[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const disc = (u: number, v: number, r: number, n = 16, ry = r, turn = 0): Q[] => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * ry, c = Math.cos(turn), s = Math.sin(turn);
  return [u + x * c - y * s, v + x * s + y * c] as Q;
});
const bar = (a: Q, b: Q, w0: number, w1 = w0): Q[] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l / 2, ny = (b[0] - a[0]) / l / 2;
  return [[a[0] - nx * w0, a[1] - ny * w0], [b[0] - nx * w1, b[1] - ny * w1], [b[0] + nx * w1, b[1] + ny * w1], [a[0] + nx * w0, a[1] + ny * w0]];
};
const slant = (u: number, v0: number, v1: number, w: number, lean: number): Q[] => [[u, v0], [u + w, v0], [u + w + lean, v1], [u + lean, v1]];

function cut(p: Q[], side: (q: Q) => number): Q[] {
  const out: Q[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = side(a), db = side(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const inside = (p: Q[], r: number[]) => cut(cut(cut(cut(p, (q) => q[0] - r[0]), (q) => r[2] - q[0]), (q) => q[1] - r[1]), (q) => r[3] - q[1]);

function paint(k: MassSite, shapes: Shape[], z0: number, surf: number, floor: number, holes: number[][] = []) {
  const base = k.model.base, gap = [0.02, 0.05, 0.12][k.lod] ?? 0.12, step = [0.0015, 0.003, 0.008][k.lod] ?? 0.008;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (w.ring || e.nx < 0.9) continue;
    const uOf = (s: number) => z0 - (e.a[1] + e.tz * s);
    for (const r of w.runs) {
      const ua = uOf(r.s0), ub = uOf(r.s1), lo = Math.max(floor, r.hide - base);
      const box = [Math.min(ua, ub), lo, Math.max(ua, ub), k.top - base - 0.12];
      if (box[3] - box[1] < 0.3) continue;
      const cells: number[][] = [];
      let from = box[0];
      for (const h of holes) {
        if (h[2] <= box[0] || h[0] >= box[2]) continue;
        if (h[0] > from) cells.push([from, box[1], h[0], box[3]]);
        cells.push([Math.max(h[0], box[0]), box[1], Math.min(h[2], box[2]), h[1]], [Math.max(h[0], box[0]), h[3], Math.min(h[2], box[2]), box[3]]);
        from = h[2];
      }
      if (from < box[2]) cells.push([from, box[1], box[2], box[3]]);
      let layer = 0;
      for (const [c, lod, p] of shapes) {
        if (k.lod > lod) continue;
        const o = gap + step * layer++;
        for (const cell of cells) {
          const q = inside(p, cell);
          if (q.length < 3) continue;
          k.m.paint({ s: surf, c });
          k.m.faceTo(q.map(([u, v]) => at(e, (z0 - u - e.a[1]) / e.tz, base + v, o)), e.nx, 0, e.nz);
        }
      }
    }
  }
}

const TEAL = 0x7fa9a2, MINT = 0xb4cfc8, PALE = 0xc9d6d8, GREY = 0xa3a8ab, PEACH = 0xdcae9e, PEACH2 = 0xc48f80, TAN = 0xb59a72;
const SLATE = 0x5f6b7c, SLATE2 = 0x7f8a99, GREEN = 0x6f8a45, GREEN2 = 0x4f6b3a, GOLD = 0xd9a93a, BROWN = 0x6b4a36, BLUE = 0x3f7fb8, CORAL = 0xc98a78, PLUM = 0x8d7fa6;

const flower = (u: number, v: number, r: number): Shape[] => [[GOLD, 0, disc(u, v, r, 8)], [BROWN, 0, disc(u, v, r * 0.4, 6)]];
const climber = (u: number, v: number, coat: number, legs: number, hat: number): Shape[] => [
  [legs, 1, bar([u, v], [u + 0.5, v - 1.1], 0.4, 0.3)],
  [legs, 0, bar([u, v], [u - 0.3, v - 1.1], 0.4, 0.3)],
  [coat, 1, bar([u, v - 0.1], [u + 0.1, v + 0.9], 0.7, 0.6)],
  [coat, 0, bar([u + 0.1, v + 0.8], [u + 0.7, v + 1.4], 0.25)],
  [0x9a6a4e, 0, disc(u + 0.12, v + 1.15, 0.22, 8)],
  [hat, 0, disc(u + 0.12, v + 1.3, 0.27, 8, 0.18)],
];

const SHAPES: Shape[] = [
  [PALE, 2, rect(0, 0, 2.6, 6)],
  [GREY, 2, rect(2.6, 0, 4.2, 6)],
  [MINT, 1, [[4.2, 2.4], [6.6, 3.6], [6.6, 6], [4.2, 6]]],
  [TAN, 2, slant(8.4, 2.2, 6, 1.1, -2.6)],
  [MINT, 1, slant(9.5, 2.2, 6, 1.0, -2.6)],
  [TAN, 2, slant(10.5, 2.2, 6, 1.1, -2.6)],
  [MINT, 1, slant(11.6, 2.2, 6, 1.0, -2.6)],
  [PEACH, 2, [[8, 6], [13.5, 3.6], [17.5, 3.4], [20, 6]]],
  [PEACH, 2, [[15.5, 2.6], [20.5, 3.0], [21.5, 6], [17, 6]]],
  [PEACH2, 0, rect(17.6, 3.6, 20.6, 3.72)],
  [PEACH2, 0, rect(17.8, 4.0, 20.8, 4.12)],
  [PEACH2, 0, rect(18, 4.4, 21, 4.52)],
  [PLUM, 1, [[20.5, 2.8], [23, 2.6], [22, 6]]],
  [TAN, 2, [[22.4, 3.4], [26.5, 2.8], [26.5, 6], [22, 6]]],
  [SLATE, 2, [[5, -0.5], [13, -0.5], [12, 2.2], [9, 3.0], [6, 2.0]]],
  [SLATE2, 1, [[7.5, 1.2], [11, 1.0], [10.4, 2.4], [8.6, 2.6]]],
  [SLATE, 2, [[13, -0.5], [20, -0.5], [19, 2.6], [16.5, 3.6], [14, 2.4]]],
  [SLATE2, 1, [[14.6, 0.6], [17.4, 0.4], [16.8, 3.0], [15.4, 2.8]]],
  [SLATE2, 2, [[20, -0.5], [26.5, -0.5], [26.5, 2.4], [23.5, 3.2], [21, 2.2]]],
  [CORAL, 1, disc(19.6, 2.4, 1.3, 12, 1.5)],
  [MINT, 1, disc(24.2, 3.0, 1.1, 12)],
  [0x2f3a33, 0, rect(8.6, 0.2, 10.4, 1.8)],
  [GREEN, 0, rect(8.6, 0.2, 9.2, 0.75)],
  [GREEN, 0, rect(9.2, 0.75, 9.8, 1.3)],
  [GREEN, 0, rect(9.8, 0.2, 10.4, 0.75)],
  [PEACH, 2, [[0, -0.5], [6.5, -0.5], [5.2, 2.4], [3.6, 1.6], [0, 0.8]]],
  [PEACH2, 0, rect(0.4, 0.5, 3.4, 0.62)],
  [PEACH2, 0, rect(1.2, 0.9, 3.8, 1.02)],
  [BROWN, 1, bar([2.6, 0.6], [2.8, 2.0], 0.35)],
  [GREEN, 2, disc(2.6, 2.0, 2.0, 12, 0.9)],
  [GREEN2, 1, disc(2.2, 1.7, 1.4, 10, 0.5)],
  [BROWN, 1, bar([5.4, 3.6], [10.6, 2.9], 0.3, 0.5)],
  [BROWN, 0, bar([5.4, 3.6], [6.8, 4.6], 0.15, 0.1)],
  [0x7a5a44, 1, disc(4.6, 3.3, 0.9, 10, 0.45, 0.3)],
  [0x7a5a44, 0, disc(5.6, 3.7, 0.6, 8, 0.25, 0.5)],
  [0xe8e2d8, 0, disc(4.5, 3.1, 0.5, 8, 0.18, 0.3)],
  [BLUE, 1, [[7.0, 0.9], [7.9, 0.9], [8.0, 2.3], [7.1, 2.3]]],
  [GREEN, 1, [[13.4, -0.5], [15.2, -0.5], [14.6, 1.6], [13.8, 1.4]]],
  ...climber(12.6, 1.6, 0x2c7f88, 0x8c6c4e, BLUE),
  ...climber(21.0, 1.8, 0x6f8a45, 0x5a4a5a, CORAL),
  ...climber(25.0, 1.7, 0xa85a86, 0x4a5568, GOLD),
  ...flower(1.4, 4.4, 0.32), ...flower(0.9, 3.5, 0.3), ...flower(2.0, 3.8, 0.26), ...flower(4.8, 4.5, 0.28), ...flower(5.6, 4.1, 0.24),
  ...flower(9.4, 3.5, 0.24), ...flower(11.4, 2.9, 0.24), ...flower(15.8, 1.6, 0.22),
];

export default {
  id: 'osm:way/615234453',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 1) return;
    const z0 = -931.3, base = k.model.base, holes: number[][] = [];
    for (const w of k.detail.walls) {
      if (w.e.nx < 0.9) continue;
      for (const p of w.fit?.panels ?? []) {
        if (!p.win) continue;
        for (let i = 0; i < p.n; i++) {
          const u = z0 - (w.e.a[1] + w.e.tz * (p.a + (i + 0.5) * p.bw)), hw = p.win.w / 2 + 0.04, v = p.base - base + p.win.sill;
          holes.push([u - hw, v - 0.04, u + hw, v + p.win.h + 0.04]);
        }
      }
    }
    holes.sort((a, b) => a[0] - b[0]);
    paint(k, SHAPES, z0, SURF.stucco, 0, holes);
  },
} satisfies Site;
