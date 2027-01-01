import { SURF, at, pt2, MODE, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';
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

const FASCIA = surf(SURF.plain, 0x8e5a4c), JOINT = surf(SURF.plain, 0x5e3a32), CAP = surf(SURF.plain, 0x2e2a28), SOFFIT = surf(SURF.plain, 0x6a5448);
const TONES = [0xb08c68, 0xa27a5c, 0xbc9a76, 0x9a7058, 0xaa8464].map((c) => surf(SURF.plain, c));
const ALU = 0xc9c9c4, METAL = surf(SURF.plain, ALU), WALK = surf(SURF.concrete, 0xa6a196), RAIL = surf(SURF.plain, 0x4a3a32);
const OUT = 0.3, BAND = 0.62, COURT = 1.7, T = 0.22, TALL = 2.15, GAP = 1.1, SIDE = 0.3, LAND = 0.6, RUN = 0.27;

const mainOf = (model: Model) => model.doors?.find((o) => o.main);
const groups = (o: Door, L: number): [number, number, number][] => [[0.45, 2.5, 2], [o.s + o.w / 2 + 0.08, L - 0.25, 3]];
const hash = (i: number) => { const v = Math.sin(i * 12.9898 + 1.7) * 43758.5453; return v - Math.floor(v); };

function arrange(city: City, model: Model, reg: Reg) {
  D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true, cornice: true, bands: true, trim: true, noSign: true });
  const o = mainOf(model);
  if (!o) return;
  const w = o.wall, y = o.ground + o.rise, head = model.masses[o.mass].y1 - BAND;
  const put = glazier(city, w, 0, w.e.len, o.ground - 0.6, model.masses[o.mass].y1, w.style.wall);
  for (const [a, b, n] of groups(o, w.e.len)) put((a + b) / 2, y + 0.25, b - a, head - 0.08 - (y + 0.25), { frame: ALU, trim: ALU, cols: n, rows: 1, recess: 0.12, frameW: 0.06 });
}

function fascia(k: MassSite, e: Edge) {
  const m = k.m, top = k.mass.y1, y0 = top - BAND, a = -OUT, b = e.len + OUT;
  m.paint(FASCIA);
  if (k.lod === 2) { flat(m, e, a, b, y0, top, OUT); return; }
  blk(m, e, a, b, y0, top, 0, OUT, false);
  m.paint(SOFFIT); lid(m, e, a, b, y0, 0, OUT, -1);
  if (k.lod) return;
  m.paint(CAP); blk(m, e, a - 0.03, b + 0.03, top - 0.06, top + 0.06, -0.1, OUT + 0.03);
  m.paint(JOINT);
  const n = Math.round(e.len / 1.2);
  for (let i = 0; i <= n; i++) { const s = (e.len * i) / n; flat(m, e, s - 0.012, s + 0.012, y0, top - 0.06, OUT + 0.008); }
}

function lattice(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, wall: Surf) {
  const m = k.m, rows = k.lod ? 5 : 14, h = (y1 - y0) / rows, pitch = k.lod ? 0.6 : 0.26, w = pitch * 0.6;
  const n = Math.max(1, Math.round((b - a) / pitch)), st = (b - a) / n, bw = (st * w) / pitch;
  for (let r = 0; r < rows; r++) for (let i = 0; i <= n; i++) {
    const p = Math.max(a, a + (i - (r % 2) * 0.5) * st), q = Math.min(b, a + (i - (r % 2) * 0.5) * st + bw);
    if (q - p < 0.03) continue;
    const lo = y0 + r * h;
    m.paint(k.lod ? wall : TONES[Math.floor(hash(r * 17 + i + a) * TONES.length)]);
    flat(m, e, p, q, lo, lo + h, o + T);
    m.faceTo([at(e, p, lo, o), at(e, q, lo, o), at(e, q, lo + h, o), at(e, p, lo + h, o)], -e.nx, 0, -e.nz);
    if (!k.lod) lid(m, e, p, q, lo + h, o, o + T, 1);
  }
}

function screen(k: MassSite, e: Edge, a: number, b: number, left: number, right: number, foot: number, g: number, o: number, wall: Surf) {
  const m = k.m, top = g + TALL, lo = g + 0.62, hi = top - 0.22, p = a + left, q = b - right;
  m.paint(wall);
  if (k.lod === 2) { m.ebox(e, a, b, foot, top, o, o + T, 1); return; }
  m.ebox(e, a, b, foot, lo, o, o + T, 1);
  m.ebox(e, a, b, hi, top, o, o + T, 0);
  m.ebox(e, a, p, lo, hi, o, o + T, 3); m.ebox(e, q, b, lo, hi, o, o + T, 3);
  lattice(k, e, p, q, lo, hi, o, wall);
  if (k.lod) return;
  const n = Math.round((b - a) / 0.11);
  for (let i = 0; i < n; i++) {
    const s = a + ((b - a) * i) / n, t = s + (b - a) / n - 0.015;
    m.paint(TONES[Math.floor(hash(i + a * 3) * TONES.length)]);
    flat(m, e, s, t, hi + 0.01, top - 0.01, o + T + 0.006);
    if (s > p - 0.05 && t < q + 0.05) flat(m, e, s, t, lo - 0.2, lo - 0.01, o + T + 0.006);
  }
}

function build(k: MassSite) {
  const o = mainOf(k.model);
  if (!k.col && k.mass.area > 20) for (const w of k.detail.walls) if (!w.ring && w.runs.some((r) => r.hide === -Infinity)) fascia(k, w.e);
  if (!o || o.mass !== k.index) return;
  const m = k.m, w = o.wall, e = w.e, L = e.len, y = o.ground + o.rise, g = o.ground, foot = g - 0.8, wall = w.style.wall;
  const a = -SIDE, b = L + SIDE, sa = o.s - GAP, sb = o.s + GAP, back = COURT - T;
  const n = Math.max(1, Math.ceil(o.rise / 0.19)), r = o.rise / n, end = LAND + (n - 1) * RUN;
  if (k.col) {
    m.ebox(e, a, sa, foot, g + TALL, back, COURT, 1); m.ebox(e, sb, b, foot, g + TALL, back, COURT, 1);
    m.ebox(e, a, a + T, foot, g + TALL, 0, back, 1); m.ebox(e, b - T, b, foot, g + TALL, 0, back, 1);
    m.ebox(e, a + T, b - T, foot, y, 0, LAND, 1);
    if (n > 1) m.faceTo([at(e, sa, y, LAND), at(e, sb, y, LAND), at(e, sb, g, end + RUN), at(e, sa, g, end + RUN)], 0, 1, 0);
    return;
  }
  screen(k, e, a, sa, 0.35, 0.35, foot, g, back, wall);
  screen(k, e, sb, b, 1.05, 0.35, foot, g, back, wall);
  m.paint(wall);
  m.ebox(e, a, a + T, foot, g + TALL, 0, back, 1); m.ebox(e, b - T, b, foot, g + TALL, 0, back, 1);
  m.paint(WALK);
  blk(m, e, a + T, b - T, foot, y, 0, LAND, false);
  if (k.lod === 2) return;
  for (let i = 1; i < n; i++) blk(m, e, sa, sb, foot, y - i * r, LAND + (i - 1) * RUN, LAND + i * RUN, false);
  const G = (s: number, q: number) => { const [x, z] = pt2(e, s, q); return at(e, s, k.groundY(x, z) + 0.05, q); };
  const pave = (p: number, q: number, o0: number, o1: number) => m.faceTo([G(p, o0), G(q, o0), G(q, o1), G(p, o1)], 0, 1, 0);
  pave(a + T, b - T, LAND, COURT); pave(sa, sb, COURT, COURT + 0.6);
  const p = o.s - o.w / 2, q = o.s + o.w / 2, head = k.mass.y1 - BAND;
  rel(k, e, METAL, p - 0.07, p - 0.005, y, y + o.h + 0.07, 0.05); rel(k, e, METAL, q + 0.005, q + 0.07, y, y + o.h + 0.07, 0.05);
  rel(k, e, METAL, p - 0.005, q + 0.005, y + o.h, y + o.h + 0.07, 0.05);
  for (const [u, v, c] of groups(o, L)) bars(k, w, u, v, y + 0.25, head - 0.08, ALU, [], Array.from({ length: c - 1 }, (_, i) => (i + 1) / c), 0.035);
  if (!k.lod) {
    m.paint(RAIL);
    m.beam(at(e, p - 0.12, y + 0.85, 0.15), at(e, p - 0.12, y + 0.85, LAND), 0.04);
    m.beam(at(e, p - 0.12, y + 0.85, LAND), at(e, p - 0.12, g + r + 0.85, end), 0.04);
    m.beam(at(e, p - 0.12, y, 0.15), at(e, p - 0.12, y + 0.85, 0.15), 0.04);
    m.beam(at(e, p - 0.12, g, end), at(e, p - 0.12, g + r + 0.85, end), 0.04);
  }
}

export default { id: 'osm:way/616176635', arrange, draw: build, collide: build } satisfies Site;
