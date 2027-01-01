import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { width: 8.6, depth: 2.0, height: 2.3, roof: 'hip', posts: 'square', rail: 'picket', spacing: 5 })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing' });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.13, apron: true, shutters: 0x3c4a3e });
}

export default {
  id: 'osm:way/897350479',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
