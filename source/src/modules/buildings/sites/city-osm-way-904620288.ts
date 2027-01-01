import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xf0eee8;

function build(k: MassSite) {
  const walls = D.outerWalls(k), front = D.wallsFacing(k, 'N')[0];
  if (k.index === 0 && front) {
    const door = D.mainDoor(k), y = k.mass.y0, len = front.e.len;
    D.stoop(k, door, { width: 2.6, landing: 1.2, rails: 'both', rail: 'iron', railColor: 0x1e1f20, color: 0x9d9a92 });
    D.entrance(k, door, { kind: 'pilaster', head: 'cornice', width: 0.36, d: 0.2, color: WHITE });
    D.cornice(k, walls, { kind: 'classic', y: k.mass.y1 + 0.08, h: 0.55, d: 0.32, color: { c: WHITE, s: 0 } });
    D.course(k, walls, { y: y + 3.2, h: 0.4, d: 0.1, color: { c: WHITE, s: 0 }, avoid: false });
    D.pilasters(k, front, { at: [0.14, len - 0.14], y0: y + 3.4, y1: k.mass.y1 - 0.47, width: 0.28, d: 0.06, kind: 'plain', color: { c: WHITE, s: 0 } });
    D.eaves(k, front, { color: WHITE });
    D.surround(k, D.windows(k, front, { floor: 1 }), { sill: 'wood', head: 'cap', casing: 0.1, color: WHITE });
    D.surround(k, D.windows(k, front, { floor: 0, where: (q) => q.width < 2 }), { sill: 'stone', head: false, casing: 0.12, color: WHITE });
    D.surround(k, D.windows(k, front, { floor: 0, where: (q) => q.width >= 2 }), { sill: { kind: 'wood', h: 0.1, d: 0.1 }, head: { kind: 'cap', h: 0.16, d: 0.14 }, casing: false, color: WHITE });
  } else if (k.index === 1) {
    D.eaves(k, walls, { frieze: 0.3, color: WHITE });
    D.surround(k, D.windows(k, front), { sill: 'stone', head: false, casing: 0.1, color: WHITE });
  }
}

export default {
  id: 'osm:way/904620288',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
