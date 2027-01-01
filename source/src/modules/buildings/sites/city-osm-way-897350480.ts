import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { height: 2.3, width: 3.2, depth: 1.5, roof: 'gable', posts: 'square', rail: 'none' })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing' });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.13, apron: true });
}

export default {
  id: 'osm:way/897350480',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
