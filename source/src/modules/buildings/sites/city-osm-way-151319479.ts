import { SURF, at, type Site, type Surf } from './_api.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xe6dcc0 };
const GLASS: Surf = { s: SURF.glass, c: 0x2c3034 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa59d90 };
const VENT: Surf = { s: SURF.plain, c: 0xc9c9c4 };
const FAN: number[] = [1180.43, 1359.05];
const VENTS: number[][] = [[1182.88, 1362.72], [1182.16, 1362.73], [1181.44, 1362.73], [1180.72, 1362.74], [1180.0, 1362.75], [1179.28, 1362.76], [1178.56, 1362.77], [1177.84, 1362.78]];
const SMALL: number[][] = [[1179.34, 1351.66], [1181.73, 1351.03], [1181.72, 1350.13]];
const T: number[] = [-0.0132, -0.9999];

export default {
  id: 'osm:way/151319479',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2 || k.index !== 0) return;
    const m = k.m, y = k.detail.roof.flatY;
    for (const d of k.doors) {
      if (!d.room || (d.seat ?? 0) > -0.5) continue;
      const e = d.wall.e, [s0, s1] = d.room, back = d.seat!, g = d.ground + d.rise, top = k.mass.y0 + 2.6;
      const r = e.tx * T[0] + e.tz * T[1] > 0 ? 1 : -1, jamb = r > 0 ? s1 : s0;
      m.paint(SLAB).ebox(e, s0, s1, d.ground - 0.5, Math.max(g, d.ground + 0.05), back, 0.05, 1);
      m.paint(CREAM).faceTo([at(e, s0, top - 0.02, back), at(e, s1, top - 0.02, back), at(e, s1, top - 0.02, 0), at(e, s0, top - 0.02, 0)], 0, -1, 0);
      const j = jamb - r * 0.02;
      m.faceTo([at(e, j, g, back), at(e, j, g, -0.25), at(e, j, top, -0.25), at(e, j, top, back)], -r * e.tx, 0, -r * e.tz);
      const a = r > 0 ? d.s + d.w / 2 + 0.08 : s0 + 0.06, b = r > 0 ? s1 - 0.06 : d.s - d.w / 2 - 0.08;
      if (b - a > 0.2) {
        m.wall(e, a, b, g, g + d.h + 0.05, 0, 0, back + 0.02);
        m.paint(GLASS).wall(e, a + 0.06, b - 0.06, g + 0.12, g + d.h - 0.02, 0, 0, back + 0.04);
      }
      if (!k.lod) m.paint(CREAM).relief(e, jamb + r * 0.08 - 0.02, jamb + r * 0.08 + 0.02, g + 1.2, k.top, 0.04);
    }
    m.paint(VENT).cyl(FAN[0], y, FAN[1], 0.55, 0.55, 0.35, k.lod ? 6 : 12);
    m.cyl(FAN[0], y + 0.35, FAN[1], 0.7, 0.15, 0.35, k.lod ? 6 : 12);
    if (k.lod) return;
    for (const [x, z] of VENTS) m.box(x, y, z, 0.6, 0.4, 0.45, T[0], T[1]);
    for (const [x, z] of SMALL) m.cyl(x, y, z, 0.2, 0.25, 0.45, 8);
  },
} satisfies Site;
