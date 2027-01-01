import { SURF, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const SILL: Surf = { s: SURF.concrete, c: 0x555b62 };
const DARK: Surf = { s: SURF.plain, c: 0x33363b };

function build(k: MassSite) {
  for (const d of k.doors) {
    const t = D.entrance(k, d, { kind: 'modern', color: DARK });
    D.hood(k, d, { kind: 'canopy', y: t ?? undefined, width: 2.4, depth: 1.3, color: DARK, roof: DARK });
  }
  if (k.col) return;
  const walls = D.outerWalls(k, { min: 1.5 });
  if (k.mass.part === 1) return;
  D.sill(k, D.windows(k, walls, { where: (o) => o.height < 2 }), { kind: 'stone', h: 0.16, d: 0.14, ext: 0.08, color: SILL });
}

export default {
  id: 'osm:way/546353373',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg); },
  draw: build,
  collide: build,
} satisfies Site;
