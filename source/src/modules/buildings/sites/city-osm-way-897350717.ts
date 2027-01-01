import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k); const front = D.frontWall(k);
  if (door) {
    const e = door.wall.e, y = door.ground + door.rise, top = y + door.h + 0.2;
    k.m.paint({ c: 0xa9a69e, s: SURF.concrete }).ebox(e, door.s - 1.3, door.s + 1.3, door.ground - 0.5, y + 0.02, 0, 1.35, 1);
    D.hood(k, door, { kind: 'gable', width: 2.4, depth: 1.2, y: top, color: 0xf2f2ee });
    k.m.paint({ c: 0xf2f2ee, s: SURF.plain });
    for (const sg of [-1, 1]) k.m.ebox(e, door.s + sg * 1.08 - 0.08, door.s + sg * 1.08 + 0.08, y, top, 1.0, 1.16, 3);
    D.entrance(k, door, { kind: 'casing' });
  }
  D.head(k, D.windows(k, front), { kind: 'cap' });
}

export default {
  id: 'osm:way/897350717',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
