import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PORCH: D.PorchOptions = { width: 7.6, depth: 2.2, roof: 'shed', rise: 0.5, posts: 'craftsman', spacing: 3.2, rail: 'cross', stair: 1.8, color: 0xe8e0cc, deck: 0x7a6a58, base: { s: 2, c: 0x9a9080 } };

function build(k: MassSite) {
  const d = D.mainDoor(k);
  D.porch(k, d, PORCH);
  D.entrance(k, d, { kind: 'casing' });
  D.surround(k, D.windows(k, D.frontWall(k)), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/904628675',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, fits: (k, d) => D.porch(k, d, PORCH) }); },
  draw: build,
  collide: build,
} satisfies Site;
