import { SURF, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const STONE: Surf = { c: 0xcfc8b8, s: SURF.dressed };

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!front) return;
  D.stoop(k, door, { width: 2.1, landing: 1.0, rails: 'both', rail: 'iron', railColor: 0x2b2b2b });
  if (k.col) return;
  D.entrance(k, door, { kind: 'pilaster', head: 'plain', width: 0.2, d: 0.2, color: STONE });
  const walls = [front, ...D.wallsFacing(k, 'S'), ...D.wallsFacing(k, 'W')];
  const y = k.mass.y0;
  D.course(k, walls, { y: y + 3.95, h: 0.22, d: 0.08, avoid: false, color: STONE });
  D.course(k, walls, { y: y + 0.72, h: 0.12, d: 0.1, color: STONE });
  D.cornice(k, walls, { kind: 'corbel', y: k.top - 0.15, h: 0.55, d: 0.2 });
  D.surround(k, D.windows(k, walls), { sill: { kind: 'stone', h: 0.14, d: 0.12 }, head: { kind: 'stone', h: 0.24 }, color: STONE });
}

export default {
  id: 'osm:way/914853293',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', cornice: true, bands: true }); },
  draw: build,
  collide: build,
} satisfies Site;
