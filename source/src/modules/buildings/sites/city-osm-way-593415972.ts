import { SURF, at, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const MAROON = { s: SURF.plain, c: 0x6a2e2e }, WHITE = { s: SURF.plain, c: 0xe6e2d8 }, BLACK = { s: SURF.plain, c: 0x1f1f21 };
const SLAB = { s: SURF.concrete, c: 0xb0aca2 };

function canopy(k: MassSite, e: Edge, y: number) {
  const m = k.m, s0 = 0.1, s1 = e.len - 0.1, d = 1.3, f = 0.18, rise = 0.55, hip = 1.0;
  const P = (s: number, h: number, o: number) => at(e, s, h, o);
  const t = y + f, A = P(s0, t, d), B = P(s1, t, d), C = P(s1, t, 0), D = P(s0, t, 0), R0 = P(s0 + hip, t + rise, 0), R1 = P(s1 - hip, t + rise, 0);
  m.paint(k.detail.style.roof);
  m.faceTo([A, B, R1, R0], e.nx, 1, e.nz);
  m.faceTo([D, A, R0], -e.tx, 1, -e.tz);
  m.faceTo([B, C, R1], e.tx, 1, e.tz);
  m.paint(WHITE);
  m.wall(e, s0, s1, y, t, 0, 0, d);
  m.faceTo([P(s0, y, 0), P(s0, y, d), A, D], -e.tx, 0, -e.tz);
  m.faceTo([P(s1, y, 0), P(s1, y, d), B, C], e.tx, 0, e.tz);
  m.paint(MAROON);
  m.faceTo([P(s0, y, 0), P(s1, y, 0), P(s1, y, d), P(s0, y, d)], 0, -1, 0);
  if (k.lod === 2) return;
  for (const s of [0.25, 1.85, 4.45, e.len - 0.25]) {
    m.beam(P(s, y - 0.85, 0.02), P(s, y - 0.05, d - 0.2), 0.12);
    if (k.lod === 0) {
      m.ebox(e, s - 0.06, s + 0.06, y - 0.12, y, 0, d - 0.08);
      m.ebox(e, s - 0.06, s + 0.06, y - 1.0, y, 0, 0.1);
    }
  }
}

function casing(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number) {
  const m = k.m.paint(MAROON), a = c - w / 2, b = c + w / 2, t = 0.12, d = 0.08;
  if (k.lod) {
    m.wall(e, a - t, b + t, y1, y1 + t, 0, 0, d); m.wall(e, a - t, b + t, y0 - t, y0, 0, 0, d);
    m.wall(e, a - t, a, y0, y1, 0, 0, d); m.wall(e, b, b + t, y0, y1, 0, 0, d);
    return;
  }
  m.relief(e, a - t, b + t, y1, y1 + t, d); m.relief(e, a - t - 0.03, b + t + 0.03, y0 - t, y0, d + 0.04);
  m.relief(e, a - t, a, y0, y1, d); m.relief(e, b, b + t, y0, y1, d);
}

export default {
  id: 'osm:way/593415972',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const w = k.detail.walls.find((q) => q.e.nx < -0.9 && q.e.len > 5);
    if (!w) return;
    const e = w.e, base = k.mass.y0;
    canopy(k, e, base + 2.45);
    if (k.lod === 2) return;
    for (const g of k.detail.gables ?? []) {
      const L = g.lights;
      if (L) casing(k, g.end.e, L.a + L.bw / 2, L.win.w, L.y + L.win.sill, L.y + L.win.sill + L.win.h);
    }
    const c: P3 = at(e, e.len / 2, 0, 0.8), g = k.groundY(c[0], c[2]);
    k.m.paint(SLAB).ebox(e, 0.1, e.len - 0.1, g - 0.4, Math.max(g, base) + 0.04, 0, 1.7, 1);
    if (k.lod) return;
    k.m.paint(BLACK);
    for (const s of [2.75, 3.15, 3.55]) k.m.relief(e, s - 0.15, s + 0.15, base + 1.25, base + 1.5, 0.1);
    k.m.paint(MAROON);
    for (const o of k.doors) {
      const q = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2 - 0.04, b = o.s + o.w / 2 + 0.04;
      if (o.wall !== w) continue;
      k.m.relief(q, a - 0.1, a, y, y + o.h + 0.04, 0.07); k.m.relief(q, b, b + 0.1, y, y + o.h + 0.04, 0.07);
      k.m.relief(q, a - 0.1, b + 0.1, y + o.h + 0.04, y + o.h + 0.16, 0.07);
    }
  },
} satisfies Site;
