import { SURF, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const GREEN: Surf = { s: SURF.plain, c: 0x3f5f5c };
const CREAM: Surf = { s: SURF.plain, c: 0xe8e2cc };

function build(k: MassSite) {
  const d = D.mainDoor(k);
  D.stoop(k, d);
  D.hood(k, d, { kind: 'hip', width: 2.2, depth: 1.1, color: GREEN });
  const walls = D.outerWalls(k);
  D.eaves(k, walls, { fascia: 0.28, frieze: 0.18, color: GREEN, soffit: 0x8f948c });
  D.surround(k, D.windows(k, walls), { casing: { width: 0.12, d: 0.05 }, sill: 'wood', head: false, color: CREAM });
}

export default {
  id: 'osm:way/651220191',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
