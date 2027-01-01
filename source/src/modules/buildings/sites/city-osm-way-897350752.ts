import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { width: 3.4, depth: 1.6, height: 2.3, roof: 'hip', posts: 'square', rail: 'none' })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'pilaster', head: 'cornice' });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.13, apron: true, shutters: 0x4a3b33 });
}

export default {
  id: 'osm:way/897350752',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
