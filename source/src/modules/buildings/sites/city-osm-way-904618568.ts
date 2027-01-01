import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) {
    if (!D.porch(k, door, { s0: 0, s1: 3.7, depth: 2.3, height: 2.3, roof: 'hip', rise: 0.4, posts: 'square', rail: 'picket' })) { D.stoop(k, door); D.hood(k, door); }
    D.entrance(k, door, { kind: 'casing' });
  }
  
  const street = D.streetWalls(k);
  D.eaves(k, street, {});
  D.surround(k, D.windows(k, street), { head: 'cap', casing: 0.12 });
  D.sill(k, D.windows(k, D.outerWalls(k).filter((w) => !street.includes(w))));
}

export default {
  id: 'osm:way/904618568',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
