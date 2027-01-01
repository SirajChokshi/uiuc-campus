import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PORCH: D.PorchOptions = { s0: 0.2, s1: 8.8, depth: 2.4, height: 2.5, roof: 'hip', rise: 0.5, posts: 'square', spacing: 4.5, rail: 'picket' };

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!D.porch(k, door, PORCH)) D.stoop(k, door);
}

export default {
  id: 'osm:way/904628584',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true, fits: (k, d) => D.porch(k, d, PORCH) }); },
  draw: build,
  collide: build,
} satisfies Site;
