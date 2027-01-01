import { SURF, type Site, type Surf } from './_api.ts';

const STONE: Surf = { s: SURF.plain, c: 0xd6ccb4 };

export default {
  id: 'osm:way/560843198',
  keepCorrections: true,
  draw(k) {
    const { m, mass, detail, top } = k;
    for (const w of detail.walls) {
      const e = w.e;
      if (k.lod === 2) { m.paint(STONE).wall(e, 0, e.len, top - 0.02, top + 0.14, 0, 0, 0.06); continue; }
      m.paint(STONE).ebox(e, -0.06, e.len + 0.06, top - 0.02, top + 0.14, -0.35, 0.06);
      if (e.nz < -0.5) continue;
      for (const s of [0.35, e.len - 0.35]) {
        m.paint(detail.style.wall).ebox(e, s - 0.4, s + 0.4, mass.foot - 0.3, top + 0.1, -0.1, 0.15, 1);
        m.paint(STONE).ebox(e, s - 0.45, s + 0.45, top + 0.1, top + 0.24, -0.1, 0.2);
        m.ebox(e, s - 0.42, s + 0.42, mass.y0 + 2.0, mass.y0 + 2.22, 0, 0.17);
      }
    }
  },
} satisfies Site;
