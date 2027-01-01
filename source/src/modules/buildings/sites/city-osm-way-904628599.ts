import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), all = D.outerWalls(k), street = [...D.wallsFacing(k, 'W'), ...D.wallsFacing(k, 'S')];
  if (!D.porch(k, door, { width: 9.4, depth: 2.2, height: 2.4, roof: 'shed', rise: 0.6, posts: 'craftsman', rail: 'picket', spacing: 4, base: { s: SURF.brick, c: 0x8c5444 } })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, all, { frieze: 0.2, brackets: 'knee', pitch: 2.6 });
  D.surround(k, D.windows(k, street), { head: 'cap', casing: 0.13, apron: true });
  D.surround(k, D.windows(k, all.filter((w) => !street.includes(w))), { head: false, casing: 0.1 });
}

export default {
  id: 'osm:way/904628599',
  arrange(city, model, reg) { D.prepare(city, model, reg, { trim: true, drop: ['brackets'] }); },
  draw: build,
  collide: build,
} satisfies Site;
