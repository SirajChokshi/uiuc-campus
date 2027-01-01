import { SURF, at, edgeAB, pt2, MODE, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const surf = (s: number, c: number): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);
}
function lid(m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, k: number) {
  m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, k, 0);
}
function blk(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, under = true) {
  flat(m, e, a, b, y0, y1, o1); cheek(m, e, a, y0, y1, o0, o1, -1); cheek(m, e, b, y0, y1, o0, o1, 1);
  lid(m, e, a, b, y1, o0, o1, 1); if (under) lid(m, e, a, b, y0, o0, o1, -1);
}
function glazier(city: City, w: Wall, a: number, b: number, y0: number, y1: number, wall: Surf, like: Win = w.style.win) {
  const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
  fit.cuts.push({ s0: a, s1: b, y0, y1, coat: { ...wall }, blank: true });
  return (c: number, y: number, ww: number, h: number, o: Partial<Win> = {}, clad: Surf = wall) => {
    const g = 0.06, win: Win = { ...like, mode: MODE.punched, floorH: h + 2 * g, w: ww, h, sill: g, recess: 0.15, deep: true, cols: 1, rows: 2, barred: true, trimBits: 0, frameW: 0.06, group: 1, band: 0, fit: 1, uneven: 0, ...o };
    delete win.lift; delete win.slab; delete win.splay; delete win.keep;
    const s0 = c - ww / 2 - g, s1 = c + ww / 2 + g, f = y - g, t = f + win.floorH;
    fit.panels.push({ src: {}, index: fit.panels.length * 3 + w.i, s0, s1, y0: f, y1: t, wall: { ...clad }, depth: 0, win, id: city.addStyle(win), rows: 1, n: 1, bw: s1 - s0, a: s0, base: f, pattern: 'punched', blank: false });
    fit.cuts.push({ s0, s1, y0: f, y1: t });
  };
}
const wallOf = (ws: Wall[], nx: number, nz: number) => ws.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
function rel(k: MassSite, e: Edge, c: Surf, a: number, b: number, y0: number, y1: number, d: number, keep = false) {
  if (b - a < 0.005 || y1 - y0 < 0.005 || (k.lod > 1 && !keep)) return;
  k.m.paint(c);
  if (k.lod) flat(k.m, e, a, b, y0, y1, d); else blk(k.m, e, a, b, y0, y1, 0, d);
}

const BRICK = surf(SURF.brick, 0xa65c48), DARK = surf(SURF.brick, 0x74402f), LIGHT = surf(SURF.brick, 0xbf7a62);
const WOOD = surf(SURF.plain, 0xcfc6b6), INSET = surf(SURF.plain, 0xaea492), CROWN = surf(SURF.plain, 0xd4cdbf), GREEN = surf(SURF.plain, 0x2f5e48);
const PAVE = surf(SURF.concrete, 0xa8a296);
const PIER = 0.4, SILL = 0.6, HEAD = 3.15, TRANSOM = 2.45, TOP = 3.75, JAMB = 0.64;

function arrange(city: City, model: Model, reg: Reg) {
  const w = wallOf(model.detail![0].walls, -0.4, 0.916), o = model.doors?.[0];
  if (!w || !o?.room) return;
  D.prepare(city, model, reg, { doors: 'main', cornice: true, bands: true, trim: true, noSign: true });
  const y = o.ground + o.rise, L = w.e.len, top = model.base + TOP;
  glazier(city, w, 0, L, top, model.base + 8, BRICK);
  for (const [a, b] of [[0, o.room[0]], [o.room[1], L]]) {
    const p = Math.max(a, PIER) + 0.1, q = Math.min(b, L - PIER) - 0.1;
    glazier(city, w, a, b, model.base - 1, top, WOOD)((p + q) / 2, y + SILL, q - p, HEAD - SILL, { frame: WOOD.c, trim: WOOD.c, rows: 1, frameW: 0.07, recess: 0.12 });
  }
}

function base(k: MassSite, e: Edge, a: number, b: number, y: number) {
  rel(k, e, WOOD, a, b, y + SILL - 0.1, y + SILL, 0.09);
  if (k.lod) return;
  const n = b - a > 1.3 ? 2 : 1, w = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const p = a + i * w + 0.12, q = a + (i + 1) * w - 0.12;
    k.m.paint(INSET); flat(k.m, e, p, q, y + 0.12, y + SILL - 0.2, 0.01);
    k.m.paint(WOOD); blk(k.m, e, p + 0.06, q - 0.06, y + 0.18, y + SILL - 0.26, 0, 0.035);
  }
}

function sides(o: Door) {
  const e = o.wall.e, [a, b] = o.room!, d = o.seat ?? -1.1;
  return [edgeAB(pt2(e, a, 0), pt2(e, o.s - JAMB, d)), edgeAB(pt2(e, o.s + JAMB, d), pt2(e, b, 0))];
}

function collide(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room) return;
  for (const f of sides(o)) flat(k.m, f, 0, f.len, o.ground - 0.5, k.model.base + TOP, 0);
}

function rail(k: MassSite, e: Edge, a: number, b: number, y: number, o: number) {
  k.m.paint(WOOD);
  if (k.lod) { flat(k.m, e, a, b, y + TRANSOM - 0.05, y + TRANSOM + 0.05, o + 0.03); return; }
  blk(k.m, e, a, b, y + TRANSOM - 0.05, y + TRANSOM + 0.05, o, o + 0.06);
  const c = (a + b) / 2; blk(k.m, e, c - 0.025, c + 0.025, y + TRANSOM + 0.05, y + HEAD, o, o + 0.04, false);
}

function draw(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || k.index) return;
  const w = o.wall, e = w.e, L = e.len, y = o.ground + o.rise, h = y + HEAD, top = k.model.base + TOP, m = k.m, c = o.s, [r0, r1] = o.room, d = o.seat ?? -1.1;
  const win = { ...w.style.win, frame: WOOD.c };
  D.cornice(k, w, { kind: 'dentil', y: k.top + 0.05, h: 0.7, d: 0.45, color: CROWN, returns: 0 });
  const a = r1 + 0.1, b = L - PIER - 0.1, hi = y + TRANSOM + 0.08, lo = hi - 0.8, out = 0.85;
  m.paint(GREEN);
  m.faceTo([at(e, a, hi, 0.02), at(e, b, hi, 0.02), at(e, b, lo + 0.22, out), at(e, a, lo + 0.22, out)], e.nx, 1, e.nz);
  flat(m, e, a, b, lo, lo + 0.22, out);
  rel(k, e, WOOD, 0.1, L - 0.1, top, top + 0.5, 0.06, true);
  rel(k, e, CROWN, 0, L, top + 0.5, top + 0.66, 0.22, true);
  for (const f of sides(o)) {
    m.paint(WOOD); flat(m, f, 0, f.len, y - 0.6, y + SILL, 0); flat(m, f, 0, f.len, h, top, 0);
    flat(m, f, 0, 0.1, y + SILL, h, 0); flat(m, f, f.len - 0.1, f.len, y + SILL, h, 0);
    k.pane(f, 0.1, f.len - 0.1, y + SILL, h, 0, win, MODE.punched);
    base(k, f, 0, f.len, y);
    if (k.lod < 2) rail(k, f, 0.1, f.len - 0.1, y, 0);
  }
  if (k.lod > 1) return;
  m.paint(GREEN);
  for (const [x, dir] of [[a, -1], [b, 1]] as const) m.faceTo([at(e, x, lo, 0), at(e, x, lo, out), at(e, x, lo + 0.22, out), at(e, x, hi, 0)], e.tx * dir, 0, e.tz * dir);
  m.paint(surf(SURF.plain, 0x234636)); lid(m, e, a, b, lo, 0, out, -1);

  base(k, e, PIER, r0, y); base(k, e, r1, L - PIER, y);
  const glass = k.m.facade && w.fit?.panels.find((q) => q.win)?.win;
  const seat = glass ? k.m.facade!.seat(glass) : 0;
  rail(k, e, PIER + 0.1, r0 - 0.1, y, seat); rail(k, e, r1 + 0.1, L - PIER - 0.1, y, seat);
  const t0 = Math.max(y + o.h + 0.14, y + TRANSOM);
  if (h - t0 > 0.25) {
    k.pane(e, c - o.w / 2, c + o.w / 2, t0, h, d + 0.02, win, MODE.punched);
    m.paint(WOOD); blk(m, e, c - JAMB, c + JAMB, t0 - 0.1, t0, d, d + 0.06);
  }
  m.paint(PAVE); lid(m, e, r0, r1, y + 0.02, d, 0, 1);
  if (!k.lod) {
    m.paint(WOOD); for (const x of [r0, r1]) blk(m, e, x - 0.07, x + 0.07, y - 0.5, top, -0.1, 0.04, false);
  }
  for (const [p, q] of [[0, PIER], [L - PIER, L]]) {
    rel(k, e, WOOD, p, q, y - 0.6, top, 0.1);
    if (!k.lod) {
      m.paint(INSET); flat(m, e, p + 0.1, q - 0.1, y + 0.8, top - 0.35, 0.105);
      m.paint(CROWN); blk(m, e, p, q, top - 0.2, top, 0.1, 0.16); blk(m, e, p, q, y - 0.6, y + 0.6, 0.1, 0.14, false);
    }
  }
  rel(k, e, CROWN, 0, L, top + 0.66, top + 0.74, 0.28);
  if (!k.lod) { m.paint(INSET); flat(m, e, 0.45, L - 0.45, top + 0.1, top + 0.4, 0.065); m.paint(WOOD); flat(m, e, 0.54, L - 0.54, top + 0.14, top + 0.36, 0.075); }
  const p0 = top + 1.0, p1 = k.top - 0.9, n = 4, cw = (L - 1.2) / n;
  rel(k, e, DARK, 0.5, L - 0.5, p0, p0 + 0.1, 0.05); rel(k, e, DARK, 0.5, L - 0.5, p1 - 0.1, p1, 0.05);
  rel(k, e, DARK, 0.5, 0.6, p0 + 0.1, p1 - 0.1, 0.05); rel(k, e, DARK, L - 0.6, L - 0.5, p0 + 0.1, p1 - 0.1, 0.05);
  if (k.lod) return;
  const rows = Math.min(7, Math.floor((p1 - p0 - 0.3) / 0.16)), mid = (rows - 1) / 2;
  for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) {
    const cx = 0.6 + (i + 0.5) * cw, yy = (p0 + p1) / 2 + (r - mid) * 0.16, off = (mid - Math.abs(r - mid)) * 0.13;
    m.paint(DARK);
    for (const sg of off ? [-1, 1] : [0]) blk(m, e, cx + sg * off - 0.065, cx + sg * off + 0.065, yy - 0.05, yy + 0.05, 0, 0.05);
    if (r === mid) { m.paint(LIGHT); blk(m, e, cx - 0.13, cx + 0.13, yy - 0.045, yy + 0.045, 0, 0.03); }
  }
}

export default { id: 'osm:way/402050787', arrange, draw, collide } satisfies Site;
