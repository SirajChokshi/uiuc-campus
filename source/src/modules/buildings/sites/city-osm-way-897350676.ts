import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { width: 9, depth: 2.6, height: 2.3, roof: 'hip', posts: 'round', rail: 'picket', spacing: 3.2 })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, D.outerWalls(k), { frieze: 0.25, brackets: 'corbel', pitch: 1.8 });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/897350676',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
