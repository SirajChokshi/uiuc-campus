import { SURF, type Site, type Surf } from './_api.ts';

const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const NAVY = flat(0x22304e), STEEL = flat(0xa7aaab), DARK = flat(0x2b2d30), GREY = flat(0xb5b6b3);

export default {
  id: 'osm:way/1169702682',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    const m = k.m, B = k.model.base, w = k.detail.walls.find((q) => q.e.nx > 0.5 && q.e.nz < -0.5);
    if (!w) return;
    const e = w.e, mid = e.len * 0.46;
    for (const d of [-3.6, 0, 3.6]) {
      const s = mid + d;
      m.paint(STEEL).relief(e, s - 1.5, s + 1.5, B + 0.95, B + 1.05, 0.4);
      if (k.lod === 0) m.paint(DARK).relief(e, s - 1.5, s + 1.5, B + 2.45, B + 2.75, 0.25);
    }
    m.paint(NAVY).ebox(e, mid - 5.6, mid + 5.6, B + 2.95, B + 3.2, 0, 1.3);
    m.paint(GREY);
    for (const d of [-2, 0, 2]) m.ebox(e, mid + d - 0.3, mid + d + 0.3, k.mass.y1, k.mass.y1 + 0.6, -5.3, -4.7, 1);
  },
} satisfies Site;
