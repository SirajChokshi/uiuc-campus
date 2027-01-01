import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { s0: 0.2, s1: 10.8, depth: 2.5, height: 2.5, roof: 'hip', rise: 0.5, posts: 'square', rail: 'picket' })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, D.outerWalls(k), { frieze: 0.25, brackets: 'corbel', pitch: 2.4 });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/904628554',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
