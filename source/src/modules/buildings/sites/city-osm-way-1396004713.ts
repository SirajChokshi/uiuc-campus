import { SURF, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const STONE: Surf = { s: SURF.stone, c: 0xd8d0bd };

function build(k: MassSite) {
  const door = D.mainDoor(k);
  D.stoop(k, door, { rails: 'none' });
  D.entrance(k, door, { kind: 'arch', width: 0.2, d: 0.1, color: STONE });
  D.surround(k, D.windows(k, D.outerWalls(k)), { head: { kind: 'stone', h: 0.18 }, sill: 'stone', color: STONE });
}

export default {
  id: 'osm:way/1396004713',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
