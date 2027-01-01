import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { height: 2.3, width: 3.0, depth: 1.6, roof: 'gable', posts: 'round', rail: 'none' })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'pilaster', head: 'cornice' });
  D.surround(k, D.windows(k, front), { head: 'keystone', sill: 'stone', shutters: 0x2c3a33 });
}

export default {
  id: 'osm:way/897350779',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
