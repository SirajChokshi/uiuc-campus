import { SURF, type Site, type Surf } from './_api.ts';

const CASE: Surf = { s: SURF.plain, c: 0xc4bba6 };
const GRILLE: Surf = { s: SURF.louver, c: 0x6f6c64 };

export default {
  id: 'overture:334_872',
  keepCorrections: true,
  draw(k) {
    const { m, mass } = k, y = mass.y0;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (e.nx < -0.5) for (const s of [2.2, 5.2]) {
        m.paint(CASE).ebox(e, s - 0.55, s + 0.55, y + 0.4, y + 2.5, 0, 0.5);
        if (k.lod < 2) {
          m.paint(GRILLE).wall(e, s - 0.42, s + 0.42, y + 0.6, y + 1.4, 0, 0, 0.51);
          m.wall(e, s - 0.42, s + 0.42, y + 1.7, y + 2.3, 0, 0, 0.51);
        }
      }
    }
  },
} satisfies Site;
