import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) {
    if (!D.porch(k, door, { width: 2.4, depth: 1.6, height: 2.3, roof: 'gable', rise: 0.65, posts: 'round', rail: 'none', stair: 1.9 })) { D.stoop(k, door); D.hood(k, door); }
    D.entrance(k, door, { kind: 'pilaster', head: 'plain' });
  }
  
  const street = D.streetWalls(k);
  D.eaves(k, street, { frieze: 0.22 });
  D.surround(k, D.windows(k, street), { head: 'cap', casing: k.lod ? false : 0.12, shutters: '#3c4a3e' });
  if (!k.lod) D.sill(k, D.windows(k, D.outerWalls(k).filter((w) => !street.includes(w))));
}

export default {
  id: 'osm:way/897350531',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
