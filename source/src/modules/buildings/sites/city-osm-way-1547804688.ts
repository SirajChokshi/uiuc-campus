import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { s0: 0.1, s1: 8, depth: 2.2, roof: 'hip', posts: 'square', spacing: 3.2, rail: 'picket', stair: 1.5 })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, D.outerWalls(k), { brackets: 'none' });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/1547804688',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
