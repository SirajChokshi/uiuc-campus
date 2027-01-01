import { SURF, at, MODE, type City, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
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
function carve(k: MassSite, e: Edge, text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number) {
  if (k.lod === 0) k.signs.push({ text, p: at(e, s, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: true, lit: false });
}
function row(w: Wall, put: (c: number, y: number, ww: number, h: number, o?: Partial<Win>) => void, c: number, y: number, n: number, ww: number, h: number, gap: number, o: Partial<Win> = {}) {
  const all = n * ww + (n - 1) * gap, a = c - all / 2;
  for (let i = 0; i < n; i++) put(a + ww / 2 + i * (ww + gap), y, ww, h, o);
  return D.opening(w, a, a + all, y, y + h);
}
function bars(k: MassSite, w: Wall, a: number, b: number, y0: number, y1: number, c: number, across: number[], up: number[] = [], t = 0.045) {
  if (k.lod > 1) return;
  const p = w.fit?.panels.find((q) => q.win && (a + b) / 2 > q.s0 && (a + b) / 2 < q.s1 && (y0 + y1) / 2 > q.y0 && (y0 + y1) / 2 < q.y1);
  const o = (p?.win && k.m.facade ? k.m.facade.seat(p.win) : 0) + 0.025;
  k.m.paint(surf(SURF.plain, c));
  for (const f of across) { const y = y0 + (y1 - y0) * f; flat(k.m, w.e, a, b, y - t, y + t, o); }
  for (const f of up) { const x = a + (b - a) * f; flat(k.m, w.e, x - t, x + t, y0, y1, o + 0.006); }
}

const BUFF = surf(SURF.brick3, 0xcfa565), RED = surf(SURF.brick, 0x8e4a3a), CROWN = surf(SURF.brick, 0x86463a), DEEP = surf(SURF.brick, 0x6e3a30), STONE = surf(SURF.dressed, 0xb3a894), FRAME = 0x5e4a3c;
const SILL = 5.4, TALL = 2.5, SASH = 1.15, GAP = 0.42;
const groups = (L: number): [number, number][] => [[2.3, 1], [L / 2, 3], [L - 2.3, 1]];
const wide = (n: number) => n * SASH + (n - 1) * GAP;

function arrange(city: City, model: Model, reg: Reg) {
  const w = wallOf(model.detail![0].walls, 0, 1), y = model.base;
  if (!w) return;
  D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, trim: true });
  const put = glazier(city, w, 0, w.e.len, y + 4.3, y + 11, BUFF, { ...w.style.win, mode: MODE.punched });
  for (const [c, n] of groups(w.e.len)) row(w, put, c, y + SILL, n, SASH, TALL, GAP, { frame: FRAME, trim: FRAME, recess: 0.2, rows: 1, frameW: 0.07 });
}

function quoin(k: MassSite, e: Edge, s: number, dir: number, y0: number, y1: number, strip: number, tooth: number, step: number) {
  const R = (p: number, q: number, a: number, b: number, d: number, keep = false) => rel(k, e, RED, Math.min(s + dir * p, s + dir * q), Math.max(s + dir * p, s + dir * q), a, b, d, keep);
  R(0, strip, y0, y1, 0.03, strip > 0.3);
  if (k.lod > 1) return;
  const n = Math.round((y1 - y0) / step), h = (y1 - y0) / n;
  for (let i = 1; i < n; i += 2) R(strip, strip + tooth, y0 + i * h, y0 + (i + 1) * h, 0.03);
}

function arch(k: MassSite, e: Edge, c: number, h: number, ext: number) {
  const m = k.m, hw = SASH / 2, rise = 0.26, t = 0.42, n = k.lod ? 4 : 10, d = 0.05;
  const R = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(hw / R), cy = h + rise - R;
  const I = (i: number, o: number) => { const q = -A + (2 * A * i) / n; return at(e, c + Math.sin(q) * R, cy + Math.cos(q) * R, o); };
  const out = hw + ext, R2 = (out * out + 0.3 * 0.3) / 0.6, A2 = Math.asin(out / R2), cy2 = h + rise + t - R2;
  const Q = (i: number, o: number) => { const q = -A2 + (2 * A2 * i) / n; return at(e, c + Math.sin(q) * R2, cy2 + Math.cos(q) * R2, o); };
  m.paint(surf(SURF.brick3, 0xbf955a)).faceTo(Array.from({ length: n + 1 }, (_, i) => I(i, 0.02)), e.nx, 0, e.nz);
  m.paint(RED);
  for (let i = 0; i < n; i++) {
    m.faceTo([I(i, d), I(i + 1, d), Q(i + 1, d), Q(i, d)], e.nx, 0, e.nz);
    if (!k.lod) { m.faceTo([Q(i, 0), Q(i + 1, 0), Q(i + 1, d), Q(i, d)], 0, 1, 0); m.faceTo([I(i, 0), I(i + 1, 0), I(i + 1, d), I(i, d)], 0, -1, 0); }
  }
  for (const g of [-1, 1]) {
    const i = g < 0 ? 0 : n, foot = at(e, c + g * out, h, d);
    m.faceTo([I(i, d), foot, Q(i, d)], e.nx, 0, e.nz);
    if (!k.lod) cheek(m, e, c + g * out, h, h + rise + t - 0.3, 0, d, g);
  }
}

function draw(k: MassSite) {
  const w = facing(k, 0, 1);
  if (!w || k.index) return;
  const e = w.e, L = e.len, y = k.model.base, s = y + SILL, h = s + TALL, top = k.mass.y1, m = k.m, foot = top - 1.15;
  rel(k, e, RED, 0, L, y + 4.3, s - 0.18, 0.05, true);
  rel(k, e, RED, 3.45, L, y + 3.75, y + 4.3, 0.05, true);
  rel(k, e, STONE, 0, L, s - 0.18, s, 0.14, true);
  quoin(k, e, 0, 1, s, foot, 0.4, 0.24, 0.3); quoin(k, e, L, -1, s, foot, 0.4, 0.24, 0.3);
  for (const [c, n] of groups(L)) {
    const a = c - wide(n) / 2, b = c + wide(n) / 2;
    quoin(k, e, a, -1, s, h, 0.22, 0.2, 0.29); quoin(k, e, b, 1, s, h, 0.22, 0.2, 0.29);
    for (let i = 0; i < n; i++) {
      const p = a + i * (SASH + GAP);
      if (i) rel(k, e, RED, p - GAP, p, s, h, 0.03);
      bars(k, w, p, p + SASH, s, h, FRAME, [0.45]);
      if (k.lod < 2) arch(k, e, p + SASH / 2, h, n > 1 ? GAP / 2 : 0.4);
    }
  }
  const t0 = foot - 0.7;
  rel(k, e, STONE, L / 2 - 0.85, L / 2 + 0.85, t0, t0 + 0.5, 0.05);
  carve(k, e, 'K 73 P', L / 2, t0 + 0.25, 0.07, 1.5, 0.4, 0x5a5046, STONE.c);
  rel(k, e, CROWN, 0, L, foot, top, 0.06, true);
  rel(k, e, DEEP, 0, L, foot, foot + 0.12, 0.12);
  rel(k, e, CROWN, 0, L, top - 0.42, top - 0.25, 0.5, true);
  rel(k, e, CROWN, 0, L, top - 0.25, top + 0.12, 0.6, true);
  if (k.lod < 2) {
    const big = [0.35, L / 2 - 1.1, L / 2 + 1.1, L - 0.35];
    for (const p of big) {
      rel(k, e, DEEP, p - 0.22, p + 0.22, foot - 0.1, top - 0.42, 0.22);
      if (!k.lod) { m.paint(DEEP); for (let j = 0; j < 5; j++) blk(m, e, p - 0.2, p + 0.2, top - 0.54 - j * 0.12, top - 0.42 - j * 0.12, 0.22, 0.48 - 0.24 * Math.sqrt(j / 5)); }
    }
    if (!k.lod) for (let i = 0; i < 3; i++) {
      const a = big[i] + 0.3, b = big[i + 1] - 0.3, n = Math.max(1, Math.round((b - a) / 0.8));
      m.paint(DEEP);
      for (let j = 0; j < n; j++) { const p = a + ((j + 0.5) * (b - a)) / n; blk(m, e, p - 0.09, p + 0.09, top - 0.85, top - 0.42, 0.06, 0.25); blk(m, e, p - 0.09, p + 0.09, top - 0.62, top - 0.42, 0.25, 0.42); }
    }
  }
}

export default { id: 'osm:way/402050784', arrange, draw } satisfies Site;
