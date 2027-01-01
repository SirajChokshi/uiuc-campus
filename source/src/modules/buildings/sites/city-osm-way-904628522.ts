import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  D.stoop(k, door, { width: 2.2, landing: 1.0, rails: 'none' });
  const top = D.entrance(k, door, { kind: 'pilaster', head: 'pediment' });
  if (top === null) D.hood(k, door, { kind: 'shed' });
  D.eaves(k, D.outerWalls(k), { frieze: 0.2 });
  D.surround(k, D.windows(k, front), { sill: 'stone', head: 'soldier', casing: false });
}

export default {
  id: 'osm:way/904628522',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
