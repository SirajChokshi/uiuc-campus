import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PORCH: D.PorchOptions = { width: 10, depth: 2.4, roof: 'hip', rise: 0.6, posts: 'round', spacing: 3.6, rail: 'picket', stair: 2.2, nosing: true, base: { s: 1, c: 0x8a5a48 } };

function build(k: MassSite) {
  const d = D.mainDoor(k);
  D.porch(k, d, PORCH);
  D.entrance(k, d, { kind: 'casing' });
  D.surround(k, D.windows(k, D.frontWall(k)), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/904628468',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, fits: (k, d) => D.porch(k, d, PORCH) }); },
  draw: build,
  collide: build,
} satisfies Site;
