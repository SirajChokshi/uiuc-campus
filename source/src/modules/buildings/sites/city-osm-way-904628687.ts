import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

function pen(k: MassSite, e: Edge, o = 0) {
  const m = k.m;
  const P = (s: number, y: number, d = 0): P3 => at(e, s, y, o + d);
  const quad = (a: number, b: number, y0: number, y1: number, d: number) => m.wall(e, a, b, y0, y1, a, y0, o + d);
  const side = (s: number, y0: number, y1: number, d0: number, d1: number, g: number) => m.faceTo([P(s, y0, d0), P(s, y0, d1), P(s, y1, d1), P(s, y1, d0)], e.tx * g, 0, e.tz * g);
  const flat = (a: number, b: number, y: number, d0: number, d1: number, g: number) => m.faceTo([P(a, y, d0), P(b, y, d0), P(b, y, d1), P(a, y, d1)], 0, g, 0);
  const box = (a: number, b: number, y0: number, y1: number, d0: number, d1: number, mask = 7) => {
    quad(a, b, y0, y1, d1);
    if (k.lod > 0) return;
    if (mask & 1) flat(a, b, y1, d0, d1, 1);
    if (mask & 2) flat(a, b, y0, d0, d1, -1);
    if (mask & 4) { side(a, y0, y1, d0, d1, -1); side(b, y0, y1, d0, d1, 1); }
  };
  const along = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
  return { P, quad, side, flat, box, along };
}

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame: number, cols = 1, rows = 2) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.06, band: 0, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25, barred: true, uneven: 0 };
  const id = k.kit.id(`s${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}`, win);
  k.m.paint({ s: SURF.plain, c: frame }, id, b - a).wall(e, a, b, y0, y1, 0, 0, o);
}


const CONC: Surf = { s: SURF.concrete, c: 0xa8a398 };
const BASE: Surf = { s: SURF.concrete, c: 0x8a857b };

function porch(k: MassSite, d: Door) {
  const m = k.m, w = d.wall, e = w.e, pal = D.palette(w.style), { P, quad, side, flat, along } = pen(k, e);
  const a = along(e.a[0], -147.0), b = e.len - 0.05, dep = 2.2, g = d.ground, y = g + d.rise + 0.015;
  const ceil = g + d.rise + 2.4, eave = ceil + 0.24, rise = 0.5, ov = 0.25, sw = 0.95, po = dep - 0.14;
  const n = Math.max(1, Math.round(d.rise / 0.17)), tread = 0.32;
  const posts = [d.s - sw - 0.12, b - 0.14];
  const far = k.lod === 2 && !k.col;
  if (!far) for (let i = 1; i < n; i++) m.paint(CONC).ebox(e, d.s - sw, d.s + sw, g - 0.6, y - (i * d.rise) / n, dep, dep + i * tread, 1);
  m.paint(BASE).ebox(e, a, b, g - 0.6, y - 0.12, 0, dep - 0.04, 3);
  if (!far) m.paint(pal.wood).ebox(e, a, b, y - 0.12, y - 0.01, 0, dep, 3);
  m.paint(pal.deck); flat(a, b, y, 0, dep, 1);
  m.paint(pal.wood);
  if (!far) for (const s of posts) {
    m.ebox(e, s - 0.1, s + 0.1, y, ceil, po - 0.1, po + 0.1, 3);
    if (k.lod === 0 && !k.col) { m.ebox(e, s - 0.13, s + 0.13, y, y + 0.3, po - 0.13, po + 0.13, 1); m.ebox(e, s - 0.13, s + 0.13, ceil - 0.14, ceil, po - 0.13, po + 0.13, 2); }
  }
  D.railing(k, w, { path: [[a, y, po], [posts[0], y, po]], kind: 'picket', h: 0.9, pitch: 9 });
  D.railing(k, w, { path: [[posts[1], y, 0.05], [posts[1], y, po]], kind: 'picket', h: 0.9, pitch: 9 });
  if (k.col) return;
  const w0 = dep + (n - 1) * tread, [gx, gz] = pt2(e, d.s, w0 + 1.6), gy = Math.max(g, k.groundY(gx, gz)) + 0.03;
  if (!far) m.paint(CONC).ebox(e, d.s - 0.7, d.s + 0.7, g - 0.6, gy, w0, w0 + 1.75, 1);
  if (!far) { m.paint(pal.wood).ebox(e, a, b, ceil, eave, 0, dep, 3); m.paint(pal.soffit); flat(a, b, ceil, 0, dep, -1); flat(a, b + ov, eave - 0.14, 0, dep + ov, -1); }
  const R = dep + ov, B = b + ov, hip = B - 1.5;
  m.paint(k.detail.style.roof);
  m.faceTo([P(a, eave, R), P(B, eave, R), P(hip, eave + rise, 0), P(a, eave + rise, 0)], e.nx, 3, e.nz);
  m.faceTo([P(B, eave, R), P(B, eave, 0), P(hip, eave + rise, 0)], e.tx, 3, e.tz);
  if (k.lod < 2) { m.paint(pal.wood); quad(a, B, eave - 0.14, eave, R); side(B, eave - 0.14, eave, 0, R, 1); }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (d) { porch(k, d); D.entrance(k, d, { kind: 'casing', head: 'plain' }); }
  if (k.col) return;
  D.surround(k, D.windows(k, D.wallsFacing(k, 'E')), { casing: 0.13, head: 'cap', sill: 'wood' });
  D.eaves(k, D.outerWalls(k), { frieze: 0.22 });
}

export default {
  id: 'osm:way/904628687',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
