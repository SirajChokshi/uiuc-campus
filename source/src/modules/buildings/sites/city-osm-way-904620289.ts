import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  if (!D.porch(k, door, { s0: 0, s1: 8.6, depth: 2.5, roof: 'shed', rise: 0.5, posts: 'square', rail: 'picket' })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing' });
}

export default {
  id: 'osm:way/904620289', keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build, collide: build,
} satisfies Site;
