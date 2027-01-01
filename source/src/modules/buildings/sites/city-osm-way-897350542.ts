import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PALE = { c: 0xa9a887, s: SURF.plain }, WALL = { c: 0x8f9468, s: SURF.siding }, RED = 0x7a3330;

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  const w = door.wall, e = w.e;
  const p = D.porch(k, door, { s0: 0.3, s1: e.len - 0.3, depth: 2.4, height: 2.7, roof: 'hip', rise: 0.8, posts: 'square', spacing: 6, rail: 'none', stair: 2, color: PALE, base: WALL, roofColor: 0x4c4f4e, steps: { c: 0x6e2f2c, s: SURF.plain } });
  if (p) {
    const o = p.depth - 0.16, l = p.s0 + 0.16, r = p.s1 - 0.16, y = p.floor;
    const sl = door.s - 1.15, sr = door.s + 1.15;
    D.railing(k, w, { path: [[l, y, 0.05], [l, y, o], [sl, y, o]], kind: 'solid', h: 0.85, color: WALL });
    D.railing(k, w, { path: [[sr, y, o], [r, y, o], [r, y, 0.05]], kind: 'solid', h: 0.85, color: WALL });
    if (!k.col && k.lod < 2) {
      const m = k.m.paint(PALE), y0 = y + 0.9, y1 = p.ceiling;
      m.ebox(e, l, sl, y + 0.82, y0, o - 0.14, o + 0.14);
      m.ebox(e, sr, r, y + 0.82, y0, o - 0.14, o + 0.14);
      m.ebox(e, l - 0.14, l + 0.14, y + 0.82, y0, 0.05, o - 0.14);
      m.ebox(e, r - 0.14, r + 0.14, y + 0.82, y0, 0.05, o - 0.14);
      for (const s of [l, sl, sr, r]) m.ebox(e, s - 0.15, s + 0.15, y, y1, o - 0.15, o + 0.15, 3);
      const t = k.lod ? 0.06 : 0.035, gap = k.lod ? 0.7 : 0.36;
      for (let q = gap; q < o - 0.2; q += gap) m.ebox(e, l - 0.03, l + 0.03, y0, y1, q - t, q + t, 3);
      for (let h = y0 + gap; h < y1 - 0.1; h += gap) m.ebox(e, l - 0.025, l + 0.025, h - t, h + t, 0, o);
    }
  } else { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing', color: RED });
  D.surround(k, D.windows(k, w), { sill: 'wood', head: 'cap', casing: 0.12, color: RED });
  D.surround(k, D.windows(k, D.wallsFacing(k, 'E')), { sill: 'wood', head: 'cap', casing: 0.1, color: RED });
  D.eaves(k, D.outerWalls(k), { frieze: 0.25, color: RED });
}

export default {
  id: 'osm:way/897350542',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); },
  draw: build,
  collide: build,
} satisfies Site;
