import { SURF, at, edgeAB, pt2, MODE, type City, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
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
function slab(m: MeshBuf, e: Edge, p: [number, number][], o0: number, o1: number) {
  m.faceTo(p.map(([s, y]) => at(e, s, y, o1)), e.nx, 0, e.nz);
  if (o0 > 0.01) m.faceTo(p.map(([s, y]) => at(e, s, y, o0)), -e.nx, 0, -e.nz);
  const cs = p.reduce((t, q) => t + q[0], 0) / p.length, cy = p.reduce((t, q) => t + q[1], 0) / p.length;
  p.forEach(([s, y], i) => {
    const [s2, y2] = p[(i + 1) % p.length], ds = (s + s2) / 2 - cs;
    m.faceTo([at(e, s, y, o0), at(e, s2, y2, o0), at(e, s2, y2, o1), at(e, s, y, o1)], e.tx * ds, (y + y2) / 2 - cy, e.tz * ds);
  });
}
const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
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

const BRICK = surf(SURF.brick, 0xa8644f), CREAM = surf(SURF.plain, 0xd9cdb4), SHADE = surf(SURF.plain, 0xbfb39a), JOINT = surf(SURF.plain, 0xb3a78f), LIME = surf(SURF.dressed, 0xcfc4ad), FRAME = 0xd8d2c4;
const SILL = 6.35, TALL = 2.3, SASH = 1.2, GAP = 0.3, BELT = 4.95, CAP = 5.6, FRIEZE = 9.6, LOW = 1.35, LOWTALL = 2.75;
const span = (n: number) => n * SASH + (n - 1) * GAP;
interface Front { piers: number[]; at: number[]; n: number[] }
const bays = (piers: number[], n: number[]): Front => ({ piers, n, at: n.map((_, i) => (piers[i] + piers[i + 1]) / 2) });
const front = (L: number) => bays([0.32, 6.72, 11.5, L - 0.32], [3, 2, 3]);
const flank = (L: number): Front => ({ piers: [0.32, 6.1, L - 0.32], at: [3.2, 8.6, 13.3, 18.0, L - 3.2], n: [3, 2, 2, 2, 2] });
const DOOR = 6.1, SHOP = 2.6;

function arrange(city: City, model: Model, reg: Reg) {
  const ws = model.detail![0].walls, w = wallOf(ws, 0, 1), side = wallOf(ws, -1, 0), y = model.base;
  if (!w || !side) return;
  D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true });
  const O = (n: number) => ({ frame: FRAME, trim: FRAME, cols: n, rows: 2, frameW: 0.07 });
  const put = glazier(city, w, 0, w.e.len, y + 4.6, y + 13, BRICK), F = front(w.e.len);
  F.n.forEach((n, i) => put(F.at[i], y + SILL, span(n), TALL, O(n)));
  const L = side.e.len, put2 = glazier(city, side, 0, L, y - 0.5, y + 13, BRICK), G = flank(L);
  G.n.forEach((n, i) => {
    put2(G.at[i], y + SILL, span(n), TALL, O(n));
    if (i < 4) put2(G.at[i], y + LOW, span(n), LOWTALL, O(n));
  });
  put2(DOOR, y + 0.35, 1.1, 3.0, { frame: 0x3a3632, trim: 0x3a3632, rows: 1 });
  put2(G.at[4], y + 0.85, SHOP, 3.6, { frame: 0x3a3632, trim: 0x3a3632, rows: 1 });
}

function mould(m: MeshBuf, e: Edge, a: number, b: number, prof: [number, number][], ends = true) {
  for (let i = 0; i + 1 < prof.length; i++) {
    const [o0, y0] = prof[i], [o1, y1] = prof[i + 1], no = y1 - y0, ny = o0 - o1;
    m.faceTo([at(e, a, y0, o0), at(e, b, y0, o0), at(e, b, y1, o1), at(e, a, y1, o1)], e.nx * no, ny, e.nz * no);
  }
  if (!ends) return;
  m.faceTo(prof.map(([o, y]) => at(e, a, y, o)), -e.tx, 0, -e.tz);
  m.faceTo(prof.map(([o, y]) => at(e, b, y, o)), e.tx, 0, e.tz);
}
const mark = (m: MeshBuf, e: Edge, p: [number, number][], o: number) => m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
function joints(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number, step = 0.75, skip?: [number, number]) {
  m.paint(JOINT);
  const n = Math.max(1, Math.round((b - a) / step));
  for (let i = 1; i < n; i++) { const x = a + ((b - a) * i) / n; if (!skip || x < skip[0] || x > skip[1]) flat(m, e, x - 0.008, x + 0.008, y0, y1, o + 0.006); }
}

function group(k: MassSite, w: Wall, c: number, y: number, n: number, h: number, capped: boolean) {
  const e = w.e, m = k.m, a = c - span(n) / 2, b = c + span(n) / 2, t = 0.26, top = y + h, hd = capped ? 0.4 : 0.24;
  for (let i = 1; i < n; i++) { const p = a + i * (SASH + GAP) - GAP; rel(k, e, CREAM, p, p + GAP, y, top, 0.04); }
  rel(k, e, CREAM, a - t, a, y, top, 0.08); rel(k, e, CREAM, b, b + t, y, top, 0.08);
  rel(k, e, CREAM, a - t, b + t, top, top + hd, 0.08, true);
  rel(k, e, CREAM, a - t - 0.08, b + t + 0.08, y - 0.16, y, 0.17);
  if (k.lod) { if (capped) rel(k, e, CREAM, a - t - 0.16, b + t + 0.16, top + hd, top + hd + 0.14, 0.26); return; }
  m.paint(SHADE);
  blk(m, e, a - 0.05, a, y, top, 0.08, 0.11, false); blk(m, e, b, b + 0.05, y, top, 0.08, 0.11, false); blk(m, e, a - 0.05, b + 0.05, top, top + 0.05, 0.08, 0.11);
  m.paint(CREAM);
  blk(m, e, a - t, a - t + 0.06, y, top + hd, 0.08, 0.13, false); blk(m, e, b + t - 0.06, b + t, y, top + hd, 0.08, 0.13, false);
  if (capped) {
    const q = top + hd;
    mould(m, e, a - t - 0.16, b + t + 0.16, [[0, q], [0.16, q], [0.22, q + 0.07], [0.28, q + 0.09], [0.28, q + 0.17], [0, q + 0.22]]);
  }
}

function pendant(k: MassSite, e: Edge, p: number, y: number, o: number, hw: number) {
  const m = k.m, w = hw * 0.8;
  m.paint(SHADE); mark(m, e, [[p - w, y], [p + w, y], [p, y - w * 1.15]], o + 0.008);
  m.paint(CREAM);
  for (const g of [-1, 1]) slab(m, e, [[p + g * w, y], [p + g * (w - 0.07), y], [p, y - w * 1.15 + 0.1], [p, y - w * 1.15]], o, o + 0.04);
  slab(m, e, [[p - w * 0.5, y - 0.03], [p + w * 0.5, y - 0.03], [p, y - w * 0.6]], o, o + 0.03);
  const y0 = y - w * 1.05, L = 1.0;
  m.paint(SHADE); mark(m, e, [[p - 0.1, y0], [p + 0.1, y0], [p + 0.02, y0 - L], [p - 0.02, y0 - L]], o + 0.008);
  m.paint(CREAM);
  for (let i = 0; i < 6; i++) {
    const yy = y0 - 0.05 - i * 0.16, r = 0.12 - i * 0.014;
    for (const g of [-1, 1]) slab(m, e, [[p, yy], [p + g * r, yy - 0.02], [p + g * r * 0.8, yy - 0.1], [p, yy - 0.15]], o, o + 0.035);
  }
  slab(m, e, [[p, y0 - L + 0.04], [p + 0.05, y0 - L - 0.04], [p, y0 - L - 0.12], [p - 0.05, y0 - L - 0.04]], o, o + 0.035);
}

function pilaster(k: MassSite, e: Edge, p: number, y0: number, y1: number, hw = 0.3) {
  rel(k, e, CREAM, p - hw, p + hw, y0, y1, 0.1, true);
  if (k.lod) return;
  const m = k.m;
  m.paint(CREAM);
  blk(m, e, p - hw - 0.05, p + hw + 0.05, y0, y0 + 0.22, 0, 0.15, false);
  mould(m, e, p - hw - 0.08, p + hw + 0.08, [[0, y1 - 0.16], [0.14, y1 - 0.16], [0.2, y1 - 0.06], [0.2, y1], [0, y1]]);
  m.paint(JOINT);
  for (let y = y0 + 0.9; y < y1 - 1.6; y += 0.7) flat(m, e, p - hw, p + hw, y, y + 0.015, 0.106);
  pendant(k, e, p, y1 - 0.26, 0.1, hw);
}

function belt(k: MassSite, e: Edge, a: number, b: number, y: number) {
  rel(k, e, CREAM, a, b, y + BELT, y + CAP, 0.2, true);
  if (k.lod) { rel(k, e, CREAM, a, b, y + CAP - 0.12, y + CAP + 0.02, 0.36); return; }
  const m = k.m, q = y + CAP - 0.2;
  m.paint(CREAM);
  mould(m, e, a, b, [[0, q], [0.26, q], [0.3, q + 0.06], [0.38, q + 0.1], [0.38, q + 0.22], [0, q + 0.26]]);
  mould(m, e, a, b, [[0, y + BELT], [0.25, y + BELT], [0.25, y + BELT + 0.08], [0.2, y + BELT + 0.1]]);
  joints(m, e, a, b, y + BELT + 0.1, q, 0.2);
}

function upper(k: MassSite, w: Wall, F: Front, skip?: [number, number]) {
  const e = w.e, y = k.model.base, f = y + FRIEZE;
  F.n.forEach((n, i) => group(k, w, F.at[i], y + SILL, n, TALL, true));
  for (const p of F.piers) pilaster(k, e, p, y + CAP, f);
  rel(k, e, CREAM, 0, e.len, f, f + 0.85, 0.08, true);
  rel(k, e, CREAM, 0, e.len, f - 0.02, f + 0.1, 0.13);
  if (k.lod) return;
  const m = k.m;
  joints(m, e, 0, e.len, f + 0.1, f + 0.68, 0.08, 0.9, skip);
  for (const p of F.piers) {
    m.paint(CREAM); blk(m, e, p - 0.3, p + 0.3, f + 0.1, f + 0.68, 0.08, 0.12, false);
    m.paint(JOINT); flat(m, e, p - 0.22, p + 0.22, f + 0.18, f + 0.2, 0.126); flat(m, e, p - 0.22, p + 0.22, f + 0.58, f + 0.6, 0.126);
    flat(m, e, p - 0.22, p - 0.2, f + 0.2, f + 0.58, 0.126); flat(m, e, p + 0.2, p + 0.22, f + 0.2, f + 0.58, 0.126);
  }
  m.paint(SHADE); flat(m, e, 0, e.len, f + 0.68, f + 0.84, 0.09);
  m.paint(CREAM);
  const n = Math.round(e.len / 0.17);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * e.len) / n, a = x - 0.045, b = x + 0.045;
    flat(m, e, a, b, f + 0.7, f + 0.84, 0.17); cheek(m, e, a, f + 0.7, f + 0.84, 0.09, 0.17, -1); cheek(m, e, b, f + 0.7, f + 0.84, 0.09, 0.17, 1); lid(m, e, a, b, f + 0.7, 0.09, 0.17, -1);
  }
}

function parapet(k: MassSite, e: Edge, a: number, b: number, r: number) {
  const t = k.top;
  k.m.paint(BRICK); blk(k.m, e, a, b, t - 0.05, t + r, -0.35, 0, false);
  if (k.lod < 2) flat(k.m, edgeAB(pt2(e, b, -0.35), pt2(e, a, -0.35)), 0, b - a, t - 0.6, t + r, 0);
  if (k.lod < 2) { k.m.paint(CREAM); blk(k.m, e, a - 0.04, b + 0.04, t + r, t + r + 0.1, -0.39, 0.04, false); }
}

function draw(k: MassSite) {
  const w = facing(k, 0, 1), side = facing(k, -1, 0);
  if (!w || !side || k.index) return;
  const e = w.e, y = k.model.base, F = front(e.len), G = flank(side.e.len), s = side.e;
  upper(k, w, F, [F.piers[1], F.piers[2]]); upper(k, side, G);

  const g = along(e, 1566.85, -562.335), g0 = g - 1.2, g1 = g + 1.2;
  belt(k, e, 0, g0, y); belt(k, e, g1, e.len, y);
  rel(k, e, CREAM, g0, g1, y + BELT - 0.1, y + 5.74, 0.008, true);
  rel(k, e, CREAM, g0 - 0.3, g1 + 0.3, y + 5.74, y + 5.9, 0.36, true);
  rel(k, e, CREAM, g0 - 0.3, g0, y + CAP, y + 5.74, 0.3); rel(k, e, CREAM, g1, g1 + 0.3, y + CAP, y + 5.74, 0.3);

  belt(k, s, 0, s.len, y);
  G.n.forEach((n, i) => { if (i < 4) { group(k, side, G.at[i], y + LOW, n, LOWTALL, false) } });
  const c = G.at[4], a = c - SHOP / 2, b = c + SHOP / 2;
  rel(k, s, LIME, 0, DOOR - 0.85, y - 0.6, y + 0.95, 0.08, true); rel(k, s, LIME, DOOR + 0.85, s.len, y - 0.6, y + 0.85, 0.08, true);
  pilaster(k, s, 0.32, y + 0.95, y + BELT); pilaster(k, s, s.len - 0.4, y + 0.85, y + BELT, 0.4);
  pilaster(k, s, a - 0.4, y + 0.85, y + BELT, 0.4);
  rel(k, s, CREAM, b, s.len - 0.8, y + 0.85, y + BELT, 0.08, true); rel(k, s, CREAM, a - 0.1, a, y + 0.85, y + BELT, 0.08, true);
  rel(k, s, CREAM, a, b, y + 4.45, y + BELT, 0.1, true);
  rel(k, s, CREAM, a, b, y + 3.5, y + 3.75, 0.06);
  if (!k.lod) {
    k.m.paint(CREAM); teeth(k.m, s, a, b, y + 3.42, y + 3.5, 0.15, 0.08, 0.05);
    joints(k.m, s, 0, DOOR - 0.85, y, y + 0.95, 0.08, 1.4); joints(k.m, s, DOOR + 0.85, s.len, y, y + 0.85, 0.08, 1.4);
    flat(k.m, s, 0, DOOR - 0.85, y + 0.5, y + 0.515, 0.086); flat(k.m, s, DOOR + 0.85, s.len, y + 0.45, y + 0.465, 0.086);
  }
  for (const [p, q] of [[DOOR - 0.85, DOOR - 0.55], [DOOR + 0.55, DOOR + 0.85]]) rel(k, s, CREAM, p, q, y - 0.5, y + 3.35, 0.12);
  rel(k, s, CREAM, DOOR - 0.85, DOOR + 0.85, y + 3.35, y + 4.3, 0.12, true);
  rel(k, s, CREAM, DOOR - 0.95, DOOR + 0.95, y + 4.3, y + 4.45, 0.22);
  rel(k, s, LIME, DOOR - 0.55, DOOR + 0.55, y - 0.5, y + 0.35, 0.3);
  if (!k.lod) { rel(k, s, SHADE, DOOR - 0.55, DOOR + 0.55, y + 3.6, y + 4.1, 0.14); rel(k, s, CREAM, DOOR - 0.55, DOOR + 0.55, y + 2.6, y + 2.75, 0.05); }

  parapet(k, e, F.piers[1] - 0.3, F.piers[2] + 0.3, 0.3);
  for (const p of [0.35, e.len - 0.35]) parapet(k, e, p - 0.35, p + 0.35, 0.3);
  parapet(k, s, 0, 0.7, 0.3);
  D.cornice(k, [side, w], { kind: 'modillion', y: y + FRIEZE + 1.6, h: 0.8, d: 0.75, pitch: 0.55, color: CREAM, returns: 0.8 });
  rel(k, e, CREAM, 0, e.len, k.top - 0.04, k.top + 0.05, 0.04); rel(k, s, CREAM, 0, s.len, k.top - 0.04, k.top + 0.05, 0.04);
  if (k.lod === 0) k.signs.push({ text: 'NAT H. COHEN', p: at(e, (F.piers[1] + F.piers[2]) / 2, y + FRIEZE + 0.39, 0.1), nx: e.nx, nz: e.nz, w: 4.1, h: 0.5, fg: 0x8a7f6c, bg: CREAM.c, serif: true, lit: false, bare: { depth: 0, layers: 0, markColor: 0xe9e6df, shadow: 0x6e685a } });
}

export default { id: 'osm:way/402050776', arrange, draw } satisfies Site;
