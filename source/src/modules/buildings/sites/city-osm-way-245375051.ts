import { SURF, at, edgeAB, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const PAINT: Surf[] = [{ s: SURF.plain, c: 0xc8b48e }, { s: SURF.plain, c: 0x5e5448 }, { s: SURF.shingle, c: 0x7d766f }];
const EDGES: [number, number, number, number][] = [
  [702.9, -573.6, 701.9, -573.6],
  [702.83, -573.6, 702.83, -575.15],
  [693.77, -573.6, 693.77, -575.15],
  [693.7, -542.6, 694.7, -542.6],
  [693.77, -542.6, 693.77, -541.05],
  [702.83, -542.6, 702.83, -541.05],
];
const BOXES: number[][] = [
  [0, 0, 0.02, 9.18, 2.6, 2.9, 0, 1.6, 1],
  [0, 0, 4.54, 4.66, 2.9, 5.8, 1.46, 1.58, 1],
  [0, 1, 0.02, 0.14, 2.9, 5.8, 1.46, 1.58, 0],
  [0, 1, 9.06, 9.18, 2.9, 5.8, 1.46, 1.58, 0],
  [0, 0, 0.02, 9.18, 5.5, 5.8, 0, 1.6, 1],
  [0, 0, 4.54, 4.66, 5.8, 8.7, 1.46, 1.58, 1],
  [0, 1, 0.02, 0.14, 5.8, 8.7, 1.46, 1.58, 0],
  [0, 1, 9.06, 9.18, 5.8, 8.7, 1.46, 1.58, 0],
  [3, 0, 0.02, 9.18, 2.6, 2.9, 0, 1.6, 1],
  [3, 0, 4.54, 4.66, 2.9, 5.8, 1.46, 1.58, 1],
  [3, 1, 0.02, 0.14, 2.9, 5.8, 1.46, 1.58, 0],
  [3, 1, 9.06, 9.18, 2.9, 5.8, 1.46, 1.58, 0],
  [3, 0, 0.02, 9.18, 5.5, 5.8, 0, 1.6, 1],
  [3, 0, 4.54, 4.66, 5.8, 8.7, 1.46, 1.58, 1],
  [3, 1, 0.02, 0.14, 5.8, 8.7, 1.46, 1.58, 0],
  [3, 1, 9.06, 9.18, 5.8, 8.7, 1.46, 1.58, 0],
];
const RAILS: number[][] = [
  [0, 0, 0.02, 9.18, 2.9, 1.55, 0],
  [1, 0, 0, 1.55, 2.9, 0, 1],
  [2, 0, 0, 1.55, 2.9, 0, 1],
  [0, 0, 0.02, 9.18, 5.8, 1.55, 0],
  [1, 0, 0, 1.55, 5.8, 0, 1],
  [2, 0, 0, 1.55, 5.8, 0, 1],
  [3, 0, 0.02, 9.18, 2.9, 1.55, 0],
  [4, 0, 0, 1.55, 2.9, 0, 1],
  [5, 0, 0, 1.55, 2.9, 0, 1],
  [3, 0, 0.02, 9.18, 5.8, 1.55, 0],
  [4, 0, 0, 1.55, 5.8, 0, 1],
  [5, 0, 0, 1.55, 5.8, 0, 1],
];
const SLOPES: number[][] = [
  [0, 2, 0, 9.2, 9.25, 8.65, -1.2, 1.75, 0.22],
  [3, 2, 0, 9.2, 9.25, 8.65, -1.2, 1.75, 0.22],
];
const SOLID: number[][] = [
];

const edges: Edge[] = EDGES.map(([a, b, c, d]) => edgeAB([a, b], [c, d]));

function both(m: MassSite['m'], e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  m.wall(e, s0, s1, y0, y1, 0, 0, o);
  m.faceTo([at(e, s0, y0, o - 0.02), at(e, s1, y0, o - 0.02), at(e, s1, y1, o - 0.02), at(e, s0, y1, o - 0.02)], -e.nx, 0, -e.nz);
}

function rail(k: MassSite, e: Edge, s0: number, s1: number, y: number, o: number, c: Surf, side: number) {
  const m = k.m.paint(c), h = 1.0;
  if (k.lod === 2) {
    if (!side) m.wall(e, s0, s1, y - 0.25, y + h, 0, 0, o);
    return;
  }
  if (k.lod === 1 || !k.fine) {
    both(m, e, s0, s1, y + h - 0.26, y + h, o);
    both(m, e, s0, s1, y, y + 0.18, o);
    const n = Math.max(1, Math.round((s1 - s0) / 0.6)), st = (s1 - s0) / n;
    for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * st; both(m, e, s - 0.15, s + 0.15, y + 0.18, y + h - 0.26, o); }
    return;
  }
  m.ebox(e, s0, s1, y + h - 0.24, y + h, o - 0.05, o + 0.05);
  m.ebox(e, s0, s1, y, y + 0.16, o - 0.04, o + 0.04);
  const n = Math.max(1, Math.round((s1 - s0) / 0.2)), st = (s1 - s0) / n, w = 0.048;
  for (let i = 0; i < n; i++) { const s = s0 + (i + 0.5) * st; m.ebox(e, s - w, s + w, y + 0.16, y + h - 0.24, o - 0.025, o + 0.025, 3); }
}

export default {
  id: 'osm:way/245375051',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const b = k.model.base, m = k.m;
    for (const [ei, p, s0, s1, y0, y1, o0, o1, lod] of BOXES) {
      if (k.lod > lod) continue;
      m.paint(PAINT[p]).ebox(edges[ei], s0, s1, b + y0, b + y1, o0, o1);
    }
    for (const [ei, p, s0, s1, y, o, side] of RAILS) rail(k, edges[ei], s0, s1, b + y, o, PAINT[p], side);
    for (const [ei, p, s0, s1, yi, yo, o0, o1, t] of SLOPES) {
      const e = edges[ei], P = (s: number, y: number, o: number) => at(e, s, b + y, o);
      m.paint(PAINT[p]).faceTo([P(s0, yi, o0), P(s1, yi, o0), P(s1, yo, o1), P(s0, yo, o1)], 0, 1, 0);
      if (k.lod === 2) continue;
      m.paint({ s: SURF.plain, c: shade(PAINT[p].c, 0.7) });
      m.faceTo([P(s0, yi - t, o0), P(s1, yi - t, o0), P(s1, yo - t, o1), P(s0, yo - t, o1)], 0, -1, 0);
      m.faceTo([P(s0, yo - t, o1), P(s1, yo - t, o1), P(s1, yo, o1), P(s0, yo, o1)], e.nx, 0, e.nz);
      m.faceTo([P(s0, yi - t, o0), P(s0, yo - t, o1), P(s0, yo, o1), P(s0, yi, o0)], -e.tx, 0, -e.tz);
      m.faceTo([P(s1, yi - t, o0), P(s1, yo - t, o1), P(s1, yo, o1), P(s1, yi, o0)], e.tx, 0, e.tz);
    }
  },
  collide(k) {
    if (k.index !== 0) return;
    const b = k.model.base;
    for (const [ei, s0, s1, y0, y1, o0, o1] of SOLID) k.m.ebox(edges[ei], s0, s1, b + y0, b + y1, o0, o1);
  },
} satisfies Site;
