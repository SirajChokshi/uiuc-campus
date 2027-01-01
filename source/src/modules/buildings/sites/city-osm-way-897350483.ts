import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k), all = D.outerWalls(k), north = D.wallsFacing(k, 'N');
  if (!D.porch(k, door, { width: 7.6, depth: 2.2, height: 2.3, roof: 'hip', rise: 0.6, posts: 'round', rail: 'picket', spacing: 3.2 })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing' });
  if (k.detail.roof.shape === 'flat') D.cornice(k, all, { kind: 'plain', h: 0.35, d: 0.15 });
  else D.eaves(k, all, { frieze: 0.25, brackets: k.index === 0 ? 'corbel' : 'none', pitch: 2.2 });
  D.surround(k, D.windows(k, north), { head: 'cap', casing: 0.13, apron: true });
  D.surround(k, D.windows(k, all.filter((w) => !north.includes(w))), { head: false, casing: 0.1 });
}

export default {
  id: 'osm:way/897350483',
  arrange(city, model, reg) { D.prepare(city, model, reg, { trim: true }); },
  draw: build,
  collide: build,
} satisfies Site;
