import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  const brick = { s: SURF.brick, c: 0x8e4e3c };
  if (!D.porch(k, door, { s0: 0, s1: door.wall.e.len, depth: 2.6, roof: 'hip', rise: 0.45, gable: false, posts: 'craftsman', spacing: 4.5, rail: 'picket', color: 0xd8cba4, base: brick })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing', color: 0xd8cba4 });
  D.surround(k, D.windows(k, door.wall), { head: 'soldier', sill: 'stone' });
}

export default {
  id: 'osm:way/897350576', keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build, collide: build,
} satisfies Site;
