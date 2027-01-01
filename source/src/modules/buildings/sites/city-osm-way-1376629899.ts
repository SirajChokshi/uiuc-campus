import { SURF, at, type MassSite, type Site, type Surf, type Door } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeeae0 };
const SHADE: Surf = { s: SURF.plain, c: 0xd9d3c4 };
const STONE: Surf = { s: SURF.stone, c: 0xd8ccb0 };
const STEP: Surf = { s: SURF.concrete, c: 0xa9a59c };

function surround(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, s = d.s, y = d.ground + d.rise, hw = d.w / 2, top = y + d.h, out = d.seat ?? 0;
  const R = (a: number, b: number, y0: number, y1: number, o: number) => m.relief(e, s + a, s + b, y0, y1, out + o, k.lod > 0);
  const P = hw + 0.08, Q = P + 0.3;
  m.paint(WHITE);
  R(-Q, -P, y, top + 0.05, 0.14); R(P, Q, y, top + 0.05, 0.14);
  R(-Q, Q, top + 0.05, top + 0.42, 0.14);
  R(-Q - 0.08, Q + 0.08, top + 0.42, top + 0.52, 0.24);
  if (k.lod === 2) return;
  const W = Q + 0.06, base = top + 0.52, rise = 0.34, n = k.lod ? 4 : 10;
  const arc = (i: number, w: number, r: number, o: number) => { const t = (i / n) * 2 - 1; return at(e, s + t * w, base + r * (1 - t * t), out + o); };
  for (let i = 0; i < n; i++) {
    const a = arc(i, W, rise, 0.24), b = arc(i + 1, W, rise, 0.24);
    m.paint(WHITE);
    m.faceTo([a, b, [b[0], base, b[2]], [a[0], base, a[2]]], e.nx, 0, e.nz);
    m.faceTo([a, b, arc(i + 1, W, rise, 0), arc(i, W, rise, 0)], 0, 1, 0);
    if (k.lod === 0) {
      const c = arc(i, W - 0.2, rise - 0.1, 0.26), f = arc(i + 1, W - 0.2, rise - 0.1, 0.26);
      m.paint(SHADE);
      m.faceTo([c, f, [f[0], base + 0.02, f[2]], [c[0], base + 0.02, c[2]]], e.nx, 0, e.nz);
    }
  }
  if (k.lod === 0) {
    m.paint(WHITE);
    for (const g of [-1, 1]) {
      const a = Math.min(g * (P - 0.03), g * (Q + 0.03)), b = Math.max(g * (P - 0.03), g * (Q + 0.03));
      R(a, b, y, y + 0.3, 0.18); R(a, b, top - 0.08, top + 0.05, 0.18);
    }
    R(-0.1, 0.1, top + 0.3, top + 0.44, 0.18);
  }
  const c = k.model.base + 3.95, L = e.len;
  m.paint(STONE);
  if (s - 1.2 > 0.3) m.relief(e, 0, s - 1.2, c, c + 0.16, 0.05, k.lod > 0);
  if (L - s - 1.2 > 0.3) m.relief(e, s + 1.2, L, c, c + 0.16, 0.05, k.lod > 0);
  m.paint(STEP); m.ebox(e, s - 1.0, s + 1.0, d.ground - 0.4, Math.max(y, d.ground + 0.06), out, out + 1.2, 1);
}

export default {
  id: 'osm:way/1376629899',
  keepCorrections: true,
  draw(k) { for (const d of k.doors) if (d.main) surround(k, d); },
} satisfies Site;
