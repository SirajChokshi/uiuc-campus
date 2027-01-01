import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const BAYS = 8, DEPTH = 7.5;
const BACK: Surf = { s: SURF.plain, c: 0x2c2a28 };
const CEIL: Surf = { s: SURF.plain, c: 0x242322 };
const POST: Surf = { s: SURF.plain, c: 0x4a4641 };
const FEED = [0x8a7448, 0x6f6a45, 0x9a8458, 0x5e5140, 0x7d6a4a];

export default {
  id: 'osm:way/1104445092',
  arrange(_city, model) {
    for (const d of model.detail!) for (const h of d.hollows ?? []) h.posts = [];
  },
  draw(k) {
    const h = k.detail.hollows?.[0];
    if (!h) return;
    const m = k.m, foot = Math.min(k.mass.foot, k.model.base) - 0.5;
    for (const l of h.sides) m.paint(BACK).wall(l.e, l.s0, l.s1, foot, h.top, 0, 0, 0.04);
    for (const w of k.detail.walls) {
      if (Math.abs(w.e.nz) < 0.9) continue;
      const e = w.e, inner = edgeAB(e.b, e.a), n = k.lod === 2 ? 1 : 3;
      m.paint(k.detail.style.wall).wall(e, 0, e.len, foot, h.top + 0.05, 0, 0, 0.01);
      m.paint({ s: 0, c: shade(k.detail.style.wall.c, 0.8) }).ebox(e, 0, e.len, foot, h.top + 0.05, -0.2, 0, 3);
      for (let i = 0; i < n; i++) {
        const a = (i * e.len) / n, b = ((i + 1) * e.len) / n, east = inner.tx > 0 ? i : n - 1 - i;
        m.paint({ s: 0, c: shade(0x3a3835, 0.9 + east * 0.3) }).wall(inner, a, b, foot, h.top, 0, 0, 0.22);
      }
    }
    m.paint(CEIL);
    for (const r of h.roof) m.faceTo(r.map(([x, z]): P3 => [x, h.top - 0.04, z]), 0, -1, 0);
    const back = h.sides.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a));
    bays(k, back.e, back.s0, back.s1, h.top, foot);
  },
  collide(k) {
    const h = k.detail.hollows?.[0];
    if (!h) return;
    const back = h.sides.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a));
    const w = (back.s1 - back.s0) / BAYS, y = k.model.base;
    for (const q of k.detail.walls) if (Math.abs(q.e.nz) > 0.9) k.m.ebox(q.e, 0, q.e.len, y - 0.5, h.top, -0.2, 0);
    for (let i = 1; i < BAYS; i++) { const s = back.s0 + i * w; k.m.ebox(back.e, s - 0.2, s + 0.2, y - 0.5, y + 1.8, 0, 5.0); }
  },
} satisfies Site;

function bays(k: MassSite, e: Edge, s0: number, s1: number, top: number, foot: number) {
  const m = k.m, w = (s1 - s0) / BAYS, y = k.model.base;
  m.paint(POST);
  for (let i = 1; i < BAYS; i++) {
    const s = s0 + i * w;
    if (k.lod === 2) { if (i % 2 === 0) m.wall(e, s - 0.12, s + 0.12, y, top, 0, 0, DEPTH - 0.1); }
    else m.ebox(e, s - 0.1, s + 0.1, foot, top, DEPTH - 0.3, DEPTH - 0.1, 3);
  }
  if (k.lod === 2) return;
  m.wall(e, s0, s1, top - 0.3, top, 0, 0, DEPTH - 0.08);
  for (let i = 1; i < BAYS; i++) {
    const s = s0 + i * w;
    m.paint({ s: SURF.concrete, c: 0x55524d }).ebox(e, s - 0.15, s + 0.15, foot, y + 1.8, 0.05, 5.0, 1);
    if (k.lod === 0) m.paint({ s: SURF.concrete, c: 0x66635d }).wall(e, s - 0.15, s + 0.15, foot, y + 1.8, 0, 0, 5.02);
  }
  for (let i = 0; i < BAYS; i++) {
    if (i === 2 || i === 6) continue;
    const a = s0 + i * w + 0.2, b = a + w - 0.4, c = (a + b) / 2, hi = y + 0.9 + ((i * 7) % 3) * 0.3, lo = y - 0.1;
    const f = FEED[i % FEED.length];
    m.paint({ s: SURF.gravel, c: shade(f, 0.55) });
    const A = at(e, a, lo, 4.6), B = at(e, b, lo, 4.6), C = at(e, b, hi - 0.3, 0.1), D = at(e, a, hi - 0.3, 0.1), M = at(e, c, hi, 1.6);
    m.faceTo([A, B, M], e.nx, 1, e.nz);
    m.faceTo([B, C, M], e.tx, 1, e.tz);
    m.faceTo([C, D, M], -e.nx, 1, -e.nz);
    m.faceTo([D, A, M], -e.tx, 1, -e.tz);
  }
}
