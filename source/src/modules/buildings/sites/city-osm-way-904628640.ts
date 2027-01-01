import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PORCH: D.PorchOptions = { width: 3.2, depth: 1.6, height: 2.5, roof: 'hip', rise: 0.6, posts: 'square', spacing: 5, rail: 'picket' };

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!D.porch(k, door, PORCH)) D.stoop(k, door);
}

export default {
  id: 'osm:way/904628640',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true, fits: (k, d) => D.porch(k, d, PORCH) }); },
  draw: build,
  collide: build,
} satisfies Site;
