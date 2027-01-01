import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { height: 2.3, width: 6.4, depth: 2.5, roof: 'hip', posts: 'square', rail: 'picket', spacing: 4, stair: 1.9 })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing' });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/897350677',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
