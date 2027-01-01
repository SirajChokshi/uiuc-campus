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

const TEAL = 0x6f9c95, MINT = 0x9fc0b8, PEACH = 0xd08c78, SLATE = 0x6c7a90, SLATE2 = 0x8794a8, MOSS = 0xa3a65c, MOSS2 = 0x7f8a4c;
const JACKET = 0x2c7f88, JACKET2 = 0x1f5f69, KHAKI = 0x8c6c4e, KHAKI2 = 0x6e523b, CAP = 0xb5424e, SKIN = 0x9a6a4e, NAVY = 0x25345c, CHALK = 0xcfcac2, GOLD = 0xd8b04a, MAUVE = 0x8a6f86;

const SHAPES: Shape[] = [
  [TEAL, 2, [[0, 11.6], [2.2, 8.6], [4.4, 8.6], [4.4, 14], [0, 14]]],
  [MINT, 1, [[0, 12.7], [3.6, 11.2], [3.6, 14], [0, 14]]],
  [PEACH, 2, disc(4.3, 12.9, 2.1, 20)],
  [0xd89c88, 0, disc(4.1, 12.7, 1.3, 14)],
  [MOSS, 2, [[4.4, 7.6], [10.2, 7.0], [11.4, 8.8], [10.2, 10.4], [4.4, 10.4]]],
  [MOSS2, 1, [[6.2, 8.2], [9.2, 7.8], [8.4, 9.2], [6.8, 9.3]]],
  [MOSS2, 0, [[8.6, 9.6], [10.2, 9.0], [10.0, 10.3], [8.8, 10.3]]],
  [MINT, 2, slant(9.4, 4.2, 10.4, 1.2, 4.2)],
  [MINT, 2, slant(12.0, 4.2, 10.4, 1.0, 4.2)],
  [TEAL, 1, [[10.8, 4.2], [15.0, 4.2], [14.0, 7.4], [12.0, 7.8]]],
  [TEAL, 1, [[12.4, 8.2], [14.0, 8.0], [13.6, 9.2], [12.8, 9.0]]],
  [SLATE, 2, [[1.8, 9.0], [3.0, 6.8], [6.4, 6.4], [6.6, 8.6]]],
  [SLATE, 2, [[5.4, 7.0], [7.0, 4.2], [11.8, 4.2], [11.0, 7.4], [9.4, 8.4], [6.2, 8.8]]],
  [SLATE2, 1, [[6.8, 8.6], [7.6, 8.5], [8.8, 6.4], [8.2, 6.2]]],
  [SLATE2, 0, [[3.2, 8.6], [4.2, 8.5], [4.6, 7.4], [4.0, 7.5]]],
  [MAUVE, 1, [[10.8, 6.8], [12.4, 6.7], [12.6, 7.8], [11.2, 8.1]]],
  [MAUVE, 0, [[11.4, 4.2], [13.0, 4.2], [12.8, 6.5], [11.6, 6.6]]],
  [JACKET2, 1, [[3.0, 11.2], [4.1, 11.4], [4.4, 8.8], [3.8, 8.8]]],
  [KHAKI2, 1, bar([3.6, 10.0], [4.2, 8.6], 0.75, 0.6)],
  [KHAKI, 2, bar([2.3, 10.2], [4.0, 10.1], 0.85)],
  [KHAKI, 2, bar([2.4, 10.4], [2.8, 8.6], 0.7, 0.55)],
  [JACKET, 2, [[3.0, 10.3], [4.2, 10.2], [4.1, 11.5], [3.4, 11.7]]],
  [JACKET, 1, bar([3.6, 11.3], [2.0, 10.7], 0.5, 0.4)],
  [SKIN, 0, disc(1.95, 10.55, 0.2, 8)],
  [SKIN, 1, disc(3.35, 11.95, 0.36, 10)],
  [CAP, 1, disc(3.45, 12.22, 0.42, 10, 0.3, -0.2)],
  [CHALK, 1, rect(15.4, 4.2, 19.6, 6.7)],
  [CHALK, 1, rect(16.2, 6.7, 18.8, 7.7)],
  [CHALK, 1, rect(16.9, 7.7, 18.1, 8.7)],
  [NAVY, 2, rect(15.8, 4.2, 19.2, 6.4)],
  [NAVY, 2, rect(16.6, 6.4, 18.4, 7.4)],
  [NAVY, 1, rect(17.2, 7.4, 17.8, 8.4)],
  ...([[0.6, 13.0], [1.3, 12.6], [1.3, 10.6], [1.8, 9.9], [7.2, 9.6], [9.8, 8.6], [11.2, 7.4]] as Q[]).map(([u, v]): Shape => [GOLD, 0, disc(u, v, 0.16, 6)]),
];

export default {
  id: 'osm:way/615234452',
  keepCorrections: true,
  draw(k) { paint(k, SHAPES, -931.2, SURF.stucco, 4.3); },
} satisfies Site;
