import { SURF, MODE, TRIM, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const padAt = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, d: number) => (k.lod ? flat(k, e, a, b, y0, y1, o + d) : k.m.relief(edgeAB(pt2(e, 0, o), pt2(e, e.len, o)), a, b, y0, y1, d));
function glass(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame = 0xf0eee8, cols = 1, rows = 2, group = 1) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, src = k.detail.style.win;
  const id = k.kit.id(`site|${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}|${group}`, {
    mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.06, cols, rows, trim: frame, trimBits: rows > 1 ? TRIM.rail : 0, frame, frameW: 0.06,
    seed: 7, lit: 0.5, room: src.room, band: 0, glass: src.glass || 0x2e3a40, group, shutter: 0, accent: 0, lift: 0.9, barred: true,
  });
  k.m.paint(S(frame), id, b - a).wall(e, a, b, y0, y1, Math.round(a * 3 + y0) % 9 * (b - a), 0, o);
}
function casing(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, t = 0.12, o = 0) {
  const d = 0.05;
  padAt(k, e, a - t, a, y0, y1, o, d); padAt(k, e, b, b + t, y0, y1, o, d);
  padAt(k, e, a - t, b + t, y1, y1 + t * 1.2, o, d); padAt(k, e, a - t - 0.04, b + t + 0.04, y0 - 0.08, y0, o, d + 0.04);
}
function win(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, n = 1, trim: Surf = S(0xf0eee8), o = 0.02, cols = 1, rows = 2) {
  const a = c - w / 2, b = c + w / 2;
  if (k.lod) glass(k, e, a, b, y0, y0 + h, o, trim.c, cols, rows, n);
  else for (let i = 0; i < n; i++) glass(k, e, a + (i * w) / n, a + ((i + 1) * w) / n, y0, y0 + h, o, trim.c, cols, rows);
  if (k.lod === 2) return;
  k.m.paint(trim);
  casing(k, e, a, b, y0, y0 + h, 0.12, o - 0.02);
  if (!k.lod) for (let i = 1; i < n; i++) { const s = a + (i * w) / n; padAt(k, e, s - 0.07, s + 0.07, y0, y0 + h, o - 0.02, 0.05); }
}

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) {
    const e = door.wall.e;
    const p = D.porch(k, door, { s0: 0, s1: e.len, depth: 2.45, roof: 'flat', height: 3.2, posts: 'craftsman', spacing: 4.5, rail: 'picket', stair: 2.2 });
    if (!p) D.stoop(k, door);
    else if (!k.col) {
      k.m.paint(S(0x6e5a4c, SURF.shingle_wood)).ebox(e, -0.03, e.len + 0.03, p.top - 0.05, k.mass.y1 + 0.02, 0, 2.53, 3);
      k.m.paint(D.palette(door.wall).wood).ebox(e, p.s0 - 0.09, p.s1 + 0.09, p.ceiling - 0.06, p.top + 0.12, 0, 2.62, 0);
    }
    D.entrance(k, door, { kind: 'casing', width: 0.12 });
    D.surround(k, D.windows(k, door.wall), { head: { kind: 'stone', h: 0.14, ext: 0.08 }, sill: 'stone' });
  }
  if (k.mass.part === 2) {
    const w = k.detail.walls.find((w) => w.e.nz > 0.9);
    if (w && !k.col) {
      const e = w.e, c = e.len / 2, y = k.mass.y1;
      win(k, e, c, y + 0.5, 1.6, 1.05, 2, D.palette(w).wood, 0.03);
    }
  }
  if (k.mass.part === 0) {
    D.eaves(k, [...D.wallsFacing(k, 'N'), ...D.wallsFacing(k, 'E'), ...D.wallsFacing(k, 'W')], { brackets: 'knee', pitch: 2.6 });
    D.surround(k, D.windows(k, D.outerWalls(k, { min: 1 })), { head: { kind: 'stone', h: 0.14, ext: 0.08 }, sill: 'stone' });
  }
}

export default {
  id: 'osm:way/904628592',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true, drop: ['brackets'] }); },
  draw: build,
  collide: build,
} satisfies Site;
