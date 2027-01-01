import { SURF, at, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TRIM = 0xd8d2c4, WOOD: Surf = { s: SURF.plain, c: TRIM };

function wrap(k: MassSite) {
  const d = k.model.doors?.find((q) => q.main), w = D.wallsFacing(k, 'S')[0];
  if (!d || !w) return;
  const { m, lod } = k, e = w.e, p = D.palette(w), floor = d.ground + d.rise + 0.015, ceil = floor + 2.585, eave = ceil + 0.24;
  const L = e.len, dep = 1.4, po = dep - 0.16;
  m.paint(p.base).ebox(e, 0.1, L + 0.3, d.ground - 0.6, floor - 0.02, 0, dep, 3);
  m.paint(p.deck).ebox(e, 0.1, L + 0.3, floor - 0.1, floor, 0, dep, 1);
  m.paint(WOOD);
  for (const s of [0.26, L / 2, L - 0.1]) {
    if (k.col || lod) m.ebox(e, s - 0.1, s + 0.1, floor, ceil, po - 0.1, po + 0.1, 3);
    else m.cyl(e.a[0] + e.tx * s + e.nx * po, floor, e.a[1] + e.tz * s + e.nz * po, 0.13, 0.11, ceil - floor, 10, false);
  }
  D.railing(k, w, { path: [[0.26, floor, 0.05], [0.26, floor, po], [L + 0.3, floor, po]], kind: 'picket', h: 0.9, pitch: 2.7, color: WOOD });
  if (k.col) return;
  m.paint(WOOD).ebox(e, 0.08, L + 0.3, ceil, eave, 0, dep + 0.02, 2);
  const A = at(e, -0.1, eave, 0), B = at(e, -0.1, eave, dep + 0.2), C = at(e, L + 0.3, eave, dep + 0.2), P = at(e, 0.8, eave + 0.45, 0), Q = at(e, L + 0.3, eave + 0.45, 0);
  m.paint(p.roof).faceTo([B, C, Q, P], e.nx, 2, e.nz);
  m.faceTo([A, B, P], -e.tx, 2, -e.tz);
}

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (k.mass.part === 1) wrap(k);
  if (!D.porch(k, door, { s0: 0, s1: 30, depth: 3.6, height: 2.6, roof: 'hip', rise: 0.6, posts: 'round', spacing: 3.2, rail: 'picket', stair: 2.2, color: WOOD })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing', transom: 0.35, color: TRIM });
  const walls = D.outerWalls(k);
  D.eaves(k, walls, { frieze: 0.3, color: TRIM });
  D.surround(k, D.windows(k, D.wallsFacing(k, 'S')), { head: 'cap', casing: 0.13, color: TRIM });
  D.sill(k, D.windows(k, walls.filter((w) => w.e.nz < 0.7)), { kind: 'wood', color: TRIM });
}

export default {
  id: 'osm:way/651220116',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
