import { SURF, at, edgeAB, type Door, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

function hood(k: MassSite, e: Edge, c: number, hw: number, y: number, d: number, rise: number, roof: Surf, trim: Surf) {
  const m = k.m, t = y + 0.16, inset = Math.min(hw * 0.8, d);
  m.paint(trim).ebox(e, c - hw, c + hw, y, t, 0, d);
  m.paint(roof);
  m.faceTo([at(e, c - hw, t, d), at(e, c + hw, t, d), at(e, c + hw - inset, t + rise, 0), at(e, c - hw + inset, t + rise, 0)], e.nx, 1, e.nz);
  m.faceTo([at(e, c - hw, t, d), at(e, c - hw + inset, t + rise, 0), at(e, c - hw, t, 0)], -e.tx, 1, -e.tz);
  m.faceTo([at(e, c + hw, t, d), at(e, c + hw - inset, t + rise, 0), at(e, c + hw, t, 0)], e.tx, 1, e.tz);
  if (k.lod === 0) for (const sg of [-1, 1]) m.paint(trim).beam(at(e, c + sg * (hw - 0.3), y - 0.7, 0.02), at(e, c + sg * (hw - 0.3), y, d - 0.15), 0.1);
}

function arch(k: MassSite, o: Door, fill: Surf, ring: Surf, rw: number, d: number) {
  const m = k.m, e = o.wall.e, y0 = o.ground + o.rise, y = y0 + o.h, r = o.w / 2, n = k.lod ? 5 : 10, c = o.s;
  const P = (i: number, R: number, out: number) => at(e, c + Math.cos((i / n) * Math.PI) * R, y + Math.sin((i / n) * Math.PI) * R, out);
  m.paint(fill).faceTo(Array.from({ length: n + 1 }, (_, i) => P(i, r, 0.2)), e.nx, 0, e.nz);
  m.paint(ring);
  for (let i = 0; i < n; i++) {
    m.faceTo([P(i, r, d), P(i + 1, r, d), P(i + 1, r + rw, d), P(i, r + rw, d)], e.nx, 0, e.nz);
    const a = ((i + 0.5) / n) * Math.PI;
    m.faceTo([P(i, r + rw, 0), P(i + 1, r + rw, 0), P(i + 1, r + rw, d), P(i, r + rw, d)], e.tx * Math.cos(a), Math.sin(a), e.tz * Math.cos(a));
  }
  m.relief(e, c - r - rw, c - r, y0, y, d); m.relief(e, c + r, c + r + rw, y0, y, d);
}

export default {
  id: 'osm:way/904628585',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    for (const o of k.doors) if (o.main) arch(k, o, { s: SURF.plain, c: 0x1e1a18 }, k.detail.style.wall, 0.22, 0.28);
    if (k.mass.part === 0) hood(k, edgeAB([850.3, -9.5], [863.8, -9.5]), 1.5, 1.2, k.model.base + 2.9, 0.7, 0.6, k.detail.style.roof, k.detail.style.trim);
  },
} satisfies Site;
