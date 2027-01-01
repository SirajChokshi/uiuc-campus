import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WOOD = { c: 0x8a6446, s: SURF.wood }, DARK = { c: 0x6e4f38, s: SURF.wood };

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) {
    D.sill(k, D.windows(k, D.frontWalls(k)), { kind: 'stone' });
    return;
  }
  const w = door.wall, e = w.e, top = door.ground + door.rise + 0.015;
  const a = 0.3, b = door.s + 1.7, dep = 2.3;
  const f = D.steps(k, w, { s0: door.s - 0.85, s1: door.s + 0.85, top, ground: door.ground, landing: dep, rails: 'both', rail: 'picket', railColor: WOOD, color: DARK });
  if (!f) { D.stoop(k, door); return; }
  const m = k.m;
  if (k.col) {
    m.ebox(e, a, b, door.ground - 0.5, top, 0, dep);
  } else {
    m.paint(WOOD).ebox(e, a, b, top - 0.2, top + 0.004, 0, dep);
    m.paint(DARK);
    const foot = door.ground - 0.4;
    for (const s of [a + 0.1, a + 2.5, f.s0 - 0.1, b - 0.1]) m.ebox(e, s - 0.07, s + 0.07, foot, top - 0.2, dep - 0.2, dep - 0.06, 1);
    if (k.lod === 0) {
      for (const s of [a + 0.1, b - 0.1]) m.ebox(e, s - 0.07, s + 0.07, foot, top - 0.2, 0.1, 0.24, 1);
      const n = Math.ceil((top - door.ground) / 0.18), r = (top - door.ground) / n;
      m.paint(WOOD);
      for (let i = 1; i < n; i++) m.ebox(e, f.s0, f.s1, top - i * r - 0.05, top - i * r + 0.004, dep + (i - 1) * 0.3, dep + i * 0.3 + 0.03, 1);
    }
  }
  const o = dep - 0.08;
  D.railing(k, w, { path: [[a + 0.08, top, 0.05], [a + 0.08, top, o], [f.s0 + 0.08, top, o]], kind: 'picket', h: 0.9, pitch: 2.4, color: WOOD });
  D.railing(k, w, { path: [[f.s1 - 0.08, top, o], [b - 0.08, top, o], [b - 0.08, top, 0.05]], kind: 'picket', h: 0.9, pitch: 2.4, color: WOOD });
  D.entrance(k, door, { kind: 'casing', head: 'plain', width: 0.3, d: 0.2, color: 0xd8d6cf });
  D.sill(k, D.windows(k, w), { kind: 'stone', color: 0xc9c6bd });
}

export default {
  id: 'osm:way/904628541',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); },
  draw: build,
  collide: build,
} satisfies Site;
