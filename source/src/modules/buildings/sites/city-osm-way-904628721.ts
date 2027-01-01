import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  D.stoop(k, door, { width: 2.2, landing: 1.1, rails: 'none' });
  D.entrance(k, door, { kind: 'casing' });
  D.hood(k, door, { kind: 'hip', width: 2.4, depth: 1.1 });
  D.eaves(k, door.wall, { frieze: 0.2 });
}

export default {
  id: 'osm:way/904628721',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
