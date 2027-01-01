import { SURF, at, type Site, type Surf } from './_api.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xe6dcc0 };
const GLASS: Surf = { s: SURF.glass, c: 0x2c3034 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa59d90 };
const VENT: Surf = { s: SURF.plain, c: 0xc9c9c4 };

export default {
  id: 'osm:way/126562653',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    const m = k.m, y = k.detail.roof.flatY;
    for (const d of k.doors) {
      if (!d.room || (d.seat ?? 0) > -0.5) continue;
      const e = d.wall.e, [s0, s1] = d.room, back = d.seat!, g = d.ground + d.rise, top = k.mass.y0 + 2.6;
      m.paint(SLAB).ebox(e, s0, s1, d.ground - 0.5, Math.max(g, d.ground + 0.05), back, 0.05, 1);
      m.paint(CREAM).faceTo([at(e, s0, top - 0.02, back), at(e, s1, top - 0.02, back), at(e, s1, top - 0.02, 0), at(e, s0, top - 0.02, 0)], 0, -1, 0);
      m.faceTo([at(e, s1 - 0.02, g, back), at(e, s1 - 0.02, g, -0.25), at(e, s1 - 0.02, top, -0.25), at(e, s1 - 0.02, top, back)], -e.tx, 0, -e.tz);
      const a = d.s + d.w / 2 + 0.08, b = s1 - 0.06;
      if (b - a > 0.2) {
        m.wall(e, a, b, g, g + d.h + 0.05, 0, 0, back + 0.02);
        m.paint(GLASS).wall(e, a + 0.06, b - 0.06, g + 0.12, g + d.h - 0.02, 0, 0, back + 0.04);
      }
      if (!k.lod) m.paint(CREAM).relief(e, s1 - 0.03, s1 + 0.01, top, k.top, 0.04);
    }
    if (k.lod) return;
    const [cx, cz] = k.model.c;
    m.paint(VENT);
    for (let i = 0; i < 11; i++) m.box(cx - 3.2 + i * 0.8, y, cz - 6.3, 0.45, 0.4, 0.6);
    for (let i = 0; i < 5; i++) m.box(cx - 5.6, y, cz + 3.6 + i * 0.8, 0.6, 0.4, 0.45);
  },
} satisfies Site;
