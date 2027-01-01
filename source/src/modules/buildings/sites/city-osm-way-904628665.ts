import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const d = D.mainDoor(k), f = D.frontWall(k);
  if (!D.porch(k, d, { width: 6, depth: 2.4, height: 2.4, rise: 0.5, roof: 'hip', posts: 'square', rail: 'picket' })) { D.stoop(k, d); D.hood(k, d); }
  D.entrance(k, d, { kind: 'casing' });
  
  D.eaves(k, D.outerWalls(k), { frieze: 0.2 });
  if (f) D.surround(k, D.windows(k, f), { head: 'cap', casing: 0.12 });
  D.surround(k, D.windows(k, D.outerWalls(k).filter((w) => w !== f)), { head: false });
}
export default {
  id: 'osm:way/904628665', keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { trim: true }); },
  draw: build, collide: build,
} satisfies Site;
