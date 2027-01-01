import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xf2f0ea;

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) {
    const L = door.wall.e.len;
    if (!D.porch(k, door, { s0: 0.2, s1: L - 0.2, depth: 3.0, height: 2.7, roof: 'hip', rise: 0.7, posts: 'round', spacing: 3.2, rail: 'picket', stair: 2.0, color: WHITE })) { D.stoop(k, door); D.hood(k, door); }
    D.entrance(k, door, { kind: 'pilaster', head: 'cornice', transom: 0.3, color: WHITE });
  }
  const front = D.wallsFacing(k, 'N');
  D.eaves(k, front, { brackets: 'none', frieze: 0.25, color: WHITE });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12, sill: 'stone', color: WHITE });
  D.sill(k, D.windows(k, D.outerWalls(k).filter((w) => !front.includes(w))), { kind: 'stone' });
}

export default {
  id: 'osm:way/897350713',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
