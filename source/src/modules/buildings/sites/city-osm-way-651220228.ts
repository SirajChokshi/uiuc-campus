import { SURF, type Site } from './_api.ts';

export default {
  id: 'osm:way/651220228',
  arrange(_city, model) {
    for (const d of model.doors ?? []) if (d.main) { d.kind = 'flush'; d.shade = undefined; d.hood = undefined; d.fit = undefined; }
  },
  draw(k) {
    if (k.lod === 2) return;
    for (const d of k.doors) if (d.main) k.m.paint({ s: SURF.concrete, c: 0xb4b0a8 }).ebox(d.wall.e, d.s - 1.1, d.s + 1.1, d.ground - 0.5, d.ground + Math.max(0.04, d.rise - 0.01), 0, 1.8, 1);
  },
} satisfies Site;
