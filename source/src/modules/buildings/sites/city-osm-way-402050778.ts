import { SURF, at, shade, MODE, type City, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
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
const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
function guard(m: MeshBuf, e: Edge, a: [number, number, number], b: [number, number, number], h: number, gap: number) {
  const P = (t: number, up: number): P3 => at(e, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up, a[2] + (b[2] - a[2]) * t);
  m.beam(P(0, h), P(1, h), 0.08); m.beam(P(0, 0.12), P(1, 0.12), 0.06);
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / gap)), ds = ((b[0] - a[0]) / L) * 0.02, dO = ((b[2] - a[2]) / L) * 0.02;
  for (let i = 1; i < n; i++) {
    const t = i / n, s = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, o = a[2] + (b[2] - a[2]) * t;
    const q = [at(e, s - ds, y + 0.12, o - dO), at(e, s + ds, y + 0.12, o + dO), at(e, s + ds, y + h, o + dO), at(e, s - ds, y + h, o - dO)];
    const nx = e.tx * -dO + e.nx * ds, nz = e.tz * -dO + e.nz * ds;
    m.faceTo(q, nx, 0, nz); m.faceTo(q, -nx, 0, -nz);
  }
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
function teeth(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, step: number, w: number, d: number, o = 0) {
  const n = Math.max(1, Math.round((b - a) / step));
  for (let i = 0; i < n; i++) { const c = a + ((i + 0.5) * (b - a)) / n; blk(m, e, c - w / 2, c + w / 2, y0, y1, o, o + d); }
}
function rel(k: MassSite, e: Edge, c: Surf, a: number, b: number, y0: number, y1: number, d: number, keep = false) {
  if (b - a < 0.005 || y1 - y0 < 0.005 || (k.lod > 1 && !keep)) return;
  k.m.paint(c);
  if (k.lod) flat(k.m, e, a, b, y0, y1, d); else blk(k.m, e, a, b, y0, y1, 0, d);
}
function bars(k: MassSite, w: Wall, a: number, b: number, y0: number, y1: number, c: number, across: number[], up: number[] = [], t = 0.045) {
  if (k.lod > 1) return;
  const p = w.fit?.panels.find((q) => q.win && (a + b) / 2 > q.s0 && (a + b) / 2 < q.s1 && (y0 + y1) / 2 > q.y0 && (y0 + y1) / 2 < q.y1);
  const o = (p?.win && k.m.facade ? k.m.facade.seat(p.win) : 0) + 0.025;
  k.m.paint(surf(SURF.plain, c));
  for (const f of across) { const y = y0 + (y1 - y0) * f; flat(k.m, w.e, a, b, y - t, y + t, o); }
  for (const f of up) { const x = a + (b - a) * f; flat(k.m, w.e, x - t, x + t, y0, y1, o + 0.006); }
}

const HOOD = surf(SURF.plain, 0xc9b8a0), BAND = surf(SURF.plain, 0xa99a8c), BAND2 = surf(SURF.plain, 0x9c8e83), LIP = surf(SURF.plain, 0xb3a596);
const FLASH = surf(SURF.plain, 0x5e5650), GROOVE = surf(SURF.plain, 0x8a8074), FRAME = 0x26282a;
const AGG = surf(SURF.gravel, 0x57524d), POST = surf(SURF.plain, 0x8a4438);
const SILL = 4.3, TALL = 2.15, WIDE = 1.85;
const SIDE = 3.6, END = 29.6, SC = 1.75, SW = 1.9;
const UPS = [5.7, 11.8, 20.4, 25.6], UW = 0.85, US = 5.0, UH = 2.0;
const LOWS = [11.8, 20.4, 25.6], LW = 1.2, LS = 0.35, LH = 2.5;
const SHOP = 3.0;

const O = { frame: FRAME, trim: FRAME, cols: 1, rows: 1, recess: 0.2, frameW: 0.07 };

function arrange(city: City, model: Model, reg: Reg) {
  const ws = model.detail![0].walls, w = wallOf(ws, 0, 1), side = wallOf(ws, 1, 0), back = wallOf(ws, 0, -1), y = model.base;
  if (!w || !side || !back) return;
  model.b = { ...model.b, yearBuilt: 2000 };
  D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, trim: true, noLamp: 'all' });
  const brick = w.style.wall, eifs = side.style.wall, tan = back.style.ground?.wall ?? eifs;
  glazier(city, w, 0, w.e.len, y + 3.6, y + 10, brick)(w.e.len / 2, y + SILL, WIDE, TALL, { ...O, recess: 0.24 });
  glazier(city, side, 0, SIDE, y - 1, y + 10, brick)(SC, y + 0.65, SW, 2.15, O);
  const put = glazier(city, side, SIDE, END, y - 1, y + 10, eifs);
  for (const c of UPS) put(c, y + US, UW, UH, { ...O, frame: 0x5a544c, trim: 0x5a544c, rows: 2, recess: 0.16 });
  for (const c of LOWS) put(c, y + LS, LW, LH, { ...O, frame: 0x4a443c, trim: 0x4a443c, recess: 0.38 });
  const L = side.e.len, door = model.doors?.find((o) => o.wall === side);
  const ds = door?.s ?? 30.9;
  glazier(city, side, END, L, y + SHOP, y + 10, AGG)(ds + 0.2, y + 5.3, 0.8, 1.2, { ...O, frame: 0x6a5a50, trim: 0x6a5a50 });
  glazier(city, back, 0, back.e.len, y + SHOP, y + 10, AGG);
  glazier(city, back, 0, back.e.len, y - 1, y + SHOP, tan);
}

function crown(k: MassSite, e: Edge, a: number, b: number, brick: Surf, l: number, r: number) {
  const t = k.top, m = k.m, dark = surf(brick.s, shade(brick.c, 0.82));
  const run = (c: Surf, y0: number, y1: number, d: number, keep = false) => rel(k, e, c, a - l * d, b + r * d, t + y0, t + y1, d, keep);
  run(dark, -1.42, -1.34, 0.04);
  run(brick, -1.34, -1.26, 0.07);
  if (!k.lod) {
    m.paint(dark); flat(m, e, a, b, t - 1.26, t - 1.1, 0.01);
    m.paint(brick); teeth(m, e, a, b, t - 1.26, t - 1.18, 0.34, 0.17, 0.08);
    m.paint(dark); teeth(m, e, a + 0.17, b, t - 1.18, t - 1.1, 0.34, 0.17, 0.1);
  } else run(dark, -1.26, -1.1, 0.06);
  run(brick, -1.1, -1.02, 0.11);
  run(LIP, -1.02, -0.88, 0.15, true);
  run(BAND2, -0.88, -0.42, 0.12, true);
  if (!k.lod) { m.paint(FLASH); for (const v of [-0.73, -0.58]) flat(m, e, a, b, t + v, t + v + 0.02, 0.125); }
  run(BAND, -0.42, -0.3, 0.16);
  if (k.lod > 1) run(LIP, -0.42, -0.06, 0.2, true); else run(LIP, -0.3, -0.18, 0.2);
  run(BAND, -0.18, -0.06, 0.24);
  run(FLASH, -0.06, 0.05, 0.26, true);
}

function draw(k: MassSite) {
  const w = facing(k, 0, 1), side = facing(k, 1, 0), back = facing(k, 0, -1);
  if (!w || !side || !back || k.index) return;
  const e = w.e, s = side.e, y = k.model.base, m = k.m, brick = w.style.wall, dark = surf(brick.s, shade(brick.c, 0.85));
  const c = e.len / 2, a = c - WIDE / 2, b = c + WIDE / 2, s0 = y + SILL, h = s0 + TALL;
  bars(k, w, a, b, s0, h, FRAME, [], [1 / 3, 2 / 3], 0.04);
  if (k.lod) {
    rel(k, e, HOOD, a - 0.26, b + 0.26, h, h + 0.4, 0.2, true);
    rel(k, e, HOOD, a - 0.26, a - 0.02, h - 0.42, h, 0.2, true); rel(k, e, HOOD, b + 0.02, b + 0.26, h - 0.42, h, 0.2, true);
  } else {
    m.paint(HOOD);
    blk(m, e, a - 0.26, b + 0.26, h, h + 0.4, 0, 0.2);
    blk(m, e, a - 0.26, a - 0.02, h - 0.42, h, 0, 0.2); blk(m, e, b + 0.02, b + 0.26, h - 0.42, h, 0, 0.2);
    m.paint(dark); blk(m, e, a - 0.06, b + 0.06, s0 - 0.2, s0, 0, 0.07);
    if (k.close) { m.paint(brick); teeth(m, e, a - 0.06, b + 0.06, s0 - 0.19, s0 - 0.01, 0.1, 0.08, 0.012, 0.07); }
  }
  crown(k, e, 0, e.len, brick, 0, 1); crown(k, s, 0, SIDE, brick, 1, 0);

  bars(k, side, SC - SW / 2, SC + SW / 2, y + 0.65, y + 2.8, FRAME, [], [0.5]);
  rel(k, s, dark, SC - SW / 2 - 0.06, SC + SW / 2 + 0.06, y + 0.5, y + 0.65, 0.07);

  rel(k, s, FLASH, SIDE, s.len, k.top - 0.1, k.top + 0.05, 0.06, true);
  rel(k, back.e, FLASH, 0, back.e.len, k.top - 0.1, k.top + 0.05, 0.06, true);
  const trim = surf(SURF.plain, 0xcfc5b6);
  for (const u of UPS) rel(k, s, trim, u - UW / 2 - 0.06, u + UW / 2 + 0.06, y + US - 0.1, y + US, 0.07);
  for (const u of LOWS) {
    const p = u - LW / 2, q = u + LW / 2, lo = y + LS, hi = lo + LH;
    bars(k, side, p, q, lo, hi, 0x4a443c, [0.8], [], 0.04);
    rel(k, s, trim, p - 0.16, q + 0.16, lo - 0.12, lo, 0.08);
    if (!k.lod) {
      m.paint(trim);
      blk(m, s, p - 0.14, p, lo, hi, 0, 0.05, false); blk(m, s, q, q + 0.14, lo, hi, 0, 0.05, false);
      blk(m, s, p - 0.14, q + 0.14, hi, hi + 0.16, 0, 0.06);
    }
  }
  if (k.lod < 2) {
    m.paint(GROOVE);
    flat(m, s, SIDE, END, k.top - 1.32, k.top - 1.24, 0.012);
  }
  rel(k, s, surf(SURF.concrete, 0x9d968c), SIDE, END, y - 1, y + 0.15, 0.03);

  const L = s.len, o = k.doors.find((d) => d.wall === side), ds = o?.s ?? 30.9, d = o?.seat ?? -0.7, [r0, r1] = o?.room ?? [29.8, 36.3];
  const top = y + SHOP, p = ds + 1.5, q = r1 - 0.1;
  rel(k, s, surf(SURF.plain, 0x3a3634), END - 0.1, END + 0.12, y - 1, k.top, 0.1);
  rel(k, s, surf(SURF.plain, 0x5a4c44), ds + 0.2 - 0.48, ds + 0.2 + 0.48, y + 5.22, y + 5.3, 0.06);
  const tan = back.style.ground?.wall ?? back.style.wall;
  rel(k, s, tan, r1, L + 0.02, y - 1, top, 0.02);
  rel(k, s, tan, END + 0.1, r0, y - 1, top, 0.02);
  if (q - p < 1) return;
  const floor = o ? o.ground + o.rise : y, win = { ...w.style.win, frame: FRAME };
  k.pane(s, p, q, floor + 0.4, top - 0.12, d + 0.02, win, MODE.punched);
  if (k.lod > 1) return;
  m.paint(surf(SURF.plain, FRAME));
  for (const f of [0, 1 / 3, 2 / 3, 1]) { const x = p + (q - p) * f; blk(m, s, x - 0.05, x + 0.05, floor + 0.4, top - 0.12, d, d + 0.07, false); }
  blk(m, s, p, q, top - 0.75, top - 0.67, d, d + 0.06); blk(m, s, p - 0.05, q + 0.05, top - 0.14, top, d, d + 0.07);
  blk(m, s, p - 0.05, q + 0.05, floor + 0.34, floor + 0.42, d, d + 0.09);
  m.paint(surf(SURF.concrete, 0x8f897f)); lid(m, s, r0, r1, floor - 0.005, d, 0, 1); flat(m, s, r0, r1, y - 1, floor - 0.005, 0);
  m.paint(surf(SURF.plain, 0x4a4540)); lid(m, s, r0, r1, top - 0.01, d, 0, -1);
  m.paint(POST); m.ebox(s, p - 0.3, p - 0.18, floor - 0.5, top, -0.16, -0.04);
  if (!k.lod) {
    m.paint(surf(SURF.plain, 0x222222));
    const ra = ds + 0.62, rb = p - 0.36;
    if (rb - ra > 0.1) guard(m, s, [ra, floor, -0.3], [rb + 0.02, floor, -0.3], 0.9, 0.12);
  }
}

export default { id: 'osm:way/402050778', arrange, draw } satisfies Site;
