import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CREAM = 0xe9e4c8, GREEN = { c: 0x93a682, s: SURF.plain }, GREY = { c: 0x4d4f4c, s: SURF.plain };

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  const w = door.wall, e = w.e;
  const p = D.porch(k, door, { s0: 0, s1: e.len, depth: 2.3, height: 2.75, roof: 'hip', rise: 0.6, posts: 'square', spacing: 3.8, rail: 'picket', stair: 2.1, color: CREAM, deck: GREY, base: GREY, steps: GREY });
  if (p && !k.col && k.lod < 2) {
    k.m.paint(GREEN).ebox(e, p.s0 - 0.04, p.s1 + 0.04, p.ceiling - 0.08, p.ceiling + 0.17, 0, p.depth + 0.04);
    if (k.lod === 0) {
      k.m.paint({ c: CREAM, s: SURF.plain });
      for (const s of [p.s0 + 0.16, p.s1 - 0.16]) k.m.ebox(e, s - 0.14, s + 0.14, p.floor, p.ceiling - 0.08, p.depth - 0.3, p.depth - 0.02, 3);
    }
  }
  if (!p) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing', color: CREAM });
  D.surround(k, D.windows(k, w), { sill: 'wood', head: 'cap', casing: 0.12, color: CREAM });
  D.eaves(k, D.outerWalls(k), { frieze: 0.25, color: CREAM });
}

export default {
  id: 'osm:way/1563933560',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
