import { SURF, type Site } from './_api.ts';

export default {
  id: 'osm:way/605436619',
  keepCorrections: true,
  arrange(_city, model) {
    for (const o of model.doors ?? []) if (o.main) o.fit = { ceiling: o.ground + o.rise + o.h + 0.28, beam: 0.2, pitch: 0.85, gable: 0 };
  },
  draw(k) {
    if (k.lod === 2) return;
    const d = k.doors.find((o) => o.main);
    if (!d) return;
    const e = d.wall.e, fl = d.ground + d.rise, c = d.s, blue = { s: SURF.plain, c: 0x3f8fb8 }, m = k.m.paint(blue);
    m.relief(e, c - 0.75, c + 0.75, fl + d.h, fl + d.h + 0.25, 0.1);
    for (const sg of [-1, 1]) {
      m.paint(blue).relief(e, c + sg * 0.65 - 0.1, c + sg * 0.65 + 0.1, fl, fl + d.h, 0.1);
      const s = c + sg * 1.6;
      m.paint(blue).ebox(e, s - 0.45, s + 0.45, fl + 0.1, fl + 0.85, 2.22, 2.28);
      m.paint({ s: SURF.plain, c: sg < 0 ? 0xe0b030 : 0x5aa040 }).ebox(e, s - 0.25, s + 0.25, fl + 0.28, fl + 0.68, 2.28, 2.32);
    }
  },
} satisfies Site;
