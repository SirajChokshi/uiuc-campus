import { type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), all = D.outerWalls(k), front = D.wallsFacing(k, 'W');
  if (!D.porch(k, door, { width: 3.4, depth: 2.2, height: 2.35, roof: 'gable', rise: 1.0, posts: 'square', rail: 'picket', stair: 1.6 })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, all, { frieze: 0.2 });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12, apron: true });
  D.surround(k, D.windows(k, all.filter((w) => !front.includes(w))), { head: false, casing: 0.1 });
}

export default {
  id: 'osm:way/904628725',
  arrange(city, model, reg) { D.prepare(city, model, reg, { trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
