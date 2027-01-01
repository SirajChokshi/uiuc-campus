import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) {
    if (!D.porch(k, door, { width: 2.4, depth: 1.5, height: 2.3, roof: 'gable', rise: 0.8, posts: 'square', rail: 'none', stair: 1.8 })) { D.stoop(k, door); D.hood(k, door); }
    D.entrance(k, door, { kind: 'casing' });
  }
  
  const street = D.streetWalls(k);
  D.eaves(k, street, {});
  D.surround(k, D.windows(k, street), { head: 'cap', casing: 0.12 });
  D.sill(k, D.windows(k, D.outerWalls(k).filter((w) => !street.includes(w))));
}

export default {
  id: 'osm:way/904618712',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
