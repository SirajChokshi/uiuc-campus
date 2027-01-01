import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PORCH: D.PorchOptions = { width: 3.0, depth: 1.6, roof: 'gable', rise: 0.8, posts: 'paired', rail: 'none', stair: 1.8, nosing: true };

function build(k: MassSite) {
  const d = D.mainDoor(k);
  D.porch(k, d, PORCH);
  D.entrance(k, d, { kind: 'pilaster', head: 'plain' });
  D.surround(k, D.windows(k, D.frontWall(k)), { head: 'cap', casing: 0.12 });
}

export default {
  id: 'osm:way/904628622',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, fits: (k, d) => D.porch(k, d, PORCH) }); },
  draw: build,
  collide: build,
} satisfies Site;
