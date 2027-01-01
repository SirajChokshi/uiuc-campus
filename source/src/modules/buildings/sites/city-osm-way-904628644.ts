import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!D.porch(k, door, { width: 3.0, depth: 1.8, roof: 'hip', posts: 'square', rail: 'picket' })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing', transom: 0.35 });
  D.eaves(k, D.outerWalls(k), { brackets: 'corbel', pitch: 1.8, frieze: 0.25 });
  D.surround(k, D.windows(k, D.wallsFacing(k, 'N')), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/904628644',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
