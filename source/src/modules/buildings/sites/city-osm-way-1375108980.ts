import { SURF, at, edgeAB, shade, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const FRAME: Surf = { s: SURF.plain, c: 0xcfcac0 };
const SILL: Surf = { s: SURF.concrete, c: 0xb4aea2 };

function fascia(k: MassSite) {
  const slab = k.detail.roof.slab;
  if (!slab || k.lod === 2) return;
  const { m, lod } = k, { y0, y1 } = slab, c = slab.side.c;
  const lite: Surf = { s: SURF.plain, c: shade(c, 1.12) }, dark: Surf = { s: SURF.plain, c: shade(c, 0.78) };
  for (const { q } of slab.strips) {
    const e = edgeAB(q[3], q[2]), L = e.len;
    if (L < 0.5) continue;
    const top = y1 - 0.12;
    m.paint({ s: SURF.plain, c: 0x8f867a });
    if (lod) m.wall(e, 0, L, top, y1 + 0.03, 0, 0, 0.1); else m.ebox(e, 0, L, top, y1 + 0.03, -0.15, 0.1);
    const n = Math.max(1, Math.round(L / (lod ? 0.7 : 0.35))), step = L / n;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * step;
      if (lod) { m.paint(dark).wall(e, s - 0.07, s + 0.07, y0, top, 0, 0, 0.04); continue; }
      m.paint(lite).wall(e, s - 0.05, s + 0.05, y0, top, 0, 0, 0.06);
      m.paint(dark);
      for (const d of [-1, 1]) { const x = s + d * 0.05; m.faceTo([at(e, x, y0, 0), at(e, x, y0, 0.06), at(e, x, top, 0.06), at(e, x, top, 0)], e.tx * d, 0, e.tz * d); }
    }
  }
}

function trim(k: MassSite) {
  const { m, lod } = k;
  if (lod === 2) return;
  for (const o of D.windows(k, k.detail.walls)) {
    const e = o.wall.e;
    m.paint(SILL);
    if (lod) { m.wall(e, o.s0 - 0.08, o.s1 + 0.08, o.y0 - 0.1, o.y0, 0, 0, 0.06); continue; }
    m.relief(e, o.s0 - 0.08, o.s1 + 0.08, o.y0 - 0.1, o.y0, 0.1);
    m.paint(FRAME);
    m.relief(e, o.s0 - 0.05, o.s0 + 0.03, o.y0, o.y1, 0.04, true);
    m.relief(e, o.s1 - 0.03, o.s1 + 0.05, o.y0, o.y1, 0.04, true);
    m.relief(e, o.s0 - 0.05, o.s1 + 0.05, o.y1 - 0.03, o.y1 + 0.05, 0.04, true);
    m.relief(e, o.s0, o.s1, o.y1 - 0.6, o.y1 - 0.54, 0.02, true);
  }
}

function lamp(k: MassSite) {
  const d = k.doors.find((o) => o.main), slab = k.detail.roof.slab;
  if (!d || !slab || k.lod) return;
  const e = d.wall.e, y = slab.y0 + 0.55, o = slab.depth + 0.06;
  k.m.paint({ s: SURF.plain, c: 0x8a8a86 }).ebox(e, d.s - 0.25, d.s + 0.25, y, y + 0.3, o - 0.06, o + 0.2);
  k.m.paint({ s: SURF.lamp, c: 0xfff0d8 }).ebox(e, d.s - 0.2, d.s + 0.2, y - 0.03, y, o, o + 0.17, 2);
}

export default {
  id: 'osm:way/1375108980',
  keepCorrections: true,
  draw(k) { fascia(k); trim(k); lamp(k); },
} satisfies Site;
