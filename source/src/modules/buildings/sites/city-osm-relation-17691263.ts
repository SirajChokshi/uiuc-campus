import * as KIT from './_city-0-kit.ts';
import { MODE, SURF, TRIM, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const dim = (a: Surf, k: number): Surf => ({ s: a.s, c: shade(a.c, k) });

interface Glaze { w: number; h: number; fh?: number; sill?: number; cols?: number; rows?: number; frame?: number; mode?: number; bits?: number; recess?: number; trim?: number; group?: number; glass?: number; lit?: number; lift?: number; fw?: number; accent?: number }

class Pen {
  k: MassSite; near: boolean; mid: boolean; far: boolean; n = 0;
  constructor(k: MassSite) { this.k = k; this.near = k.lod === 0; this.mid = k.lod === 1; this.far = k.lod === 2; }
  get m() { return this.k.m; }
  p(s: Surf) { this.k.m.paint(s); return this; }
  q(e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.k.m.wall(e, s0, s1, y0, y1, s0, y0, o); return this; }
  h(e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0); return this; }
  c(e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d); return this; }
  b(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = 0) {
    this.q(e, s0, s1, y0, y1, o1);
    if (!(mask & 4)) { this.c(e, s0, y0, y1, o0, o1, -1); this.c(e, s1, y0, y1, o0, o1, 1); }
    if (!(mask & 1)) this.h(e, s0, s1, y1, o0, o1, 1);
    if (!(mask & 2)) this.h(e, s0, s1, y0, o0, o1, -1);
    return this;
  }
  box(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = 0) {
    this.b(e, s0, s1, y0, y1, o0, o1, mask);
    this.k.m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o0), at(e, s0, y1, o0)], -e.nx, 0, -e.nz);
    return this;
  }
  hole(e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, wall: Surf) {
    this.p(wall).q(e, s0, s1, y0, y1, -d);
    this.p(dim(wall, 0.85)).c(e, s0, y0, y1, -d, 0, 1).c(e, s1, y0, y1, -d, 0, -1);
    this.p(dim(wall, 0.7)).h(e, s0, s1, y1, -d, 0, -1);
    this.p(dim(wall, 0.8)).h(e, s0, s1, y0, -d, 0, 1);
    return this;
  }
  f(pts: P3[], dx: number, dy: number, dz: number) { this.k.m.faceTo(pts, dx, dy, dz); return this; }
  bar(e: Edge, s: number, y0: number, y1: number, o: number, w = 0.04) {
    this.q(e, s - w / 2, s + w / 2, y0, y1, o);
    this.k.m.faceTo([at(e, s - w / 2, y0, o - 0.01), at(e, s + w / 2, y0, o - 0.01), at(e, s + w / 2, y1, o - 0.01), at(e, s - w / 2, y1, o - 0.01)], -e.nx, 0, -e.nz);
    return this;
  }
  win(key: string, e: Edge, s0: number, s1: number, y0: number, o: number, wall: Surf, g: Glaze, n = 1, rows = 1) {
    const base = this.k.detail.style.win, fh = g.fh ?? g.h, sill = g.sill ?? 0, bay = (s1 - s0) / n;
    const w: Win = { mode: g.mode ?? MODE.punched, floorH: fh, w: g.w, h: g.h, sill, recess: g.recess ?? 0.08, cols: g.cols ?? 1, rows: g.rows ?? 1, trim: g.trim ?? g.frame ?? 0x333333, trimBits: g.bits ?? 0, frame: g.frame ?? 0x333333, frameW: g.fw ?? 0.06, seed: 41, lit: g.lit ?? 0.5, room: base.room, band: 0, glass: g.glass ?? 0x3a4650, group: g.group ?? 1, shutter: 0x333333, accent: g.accent ?? g.frame ?? 0x333333, lift: g.lift ?? (g.fh ? 0 : g.h < 1.7 ? 0.8 : 0.2) };
    const id = this.k.kit.id(KEY + key, w);
    const i = this.n++;
    this.k.m.paint(wall, id, bay).wall(e, s0, s1, y0, y0 + fh * rows, bay * ((i * 3) % 17), fh * ((i * 5) % 11), o);
    return this;
  }
  pane(key: string, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, g: Partial<Glaze> = {}) {
    return this.win(key, e, s0, s1, y0, o, sf(SURF.plain, g.frame ?? 0x333333), { ...g, w: s1 - s0, h: y1 - y0 });
  }
}

const shift = (e: Edge, o: number): Edge => edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
const across = (e: Edge, s: number, o0: number, o1: number): Edge => edgeAB(pt2(e, s, o0), pt2(e, s, o1));
function carve(w: Wall, s0: number, s1: number, y0: number, y1: number) {
  w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
  w.fit.cuts.push({ s0, s1, y0, y1 });
}
function facing(walls: Wall[], nx: number, nz: number): Wall | undefined {
  return walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.8).sort((a, b) => b.e.len - a.e.len)[0];
}

function pickets(p: Pen, e: Edge, s0: number, s1: number, y: number, o: number, s: Surf, gap = 0.16, h = 1.0) {
  if (s1 - s0 < 0.1 || p.far) return;
  p.p(s);
  if (!p.near) { p.bar(e, (s0 + s1) / 2, y + h - 0.12, y + h, o, s1 - s0); if (p.mid) p.bar(e, (s0 + s1) / 2, y + 0.45, y + 0.55, o, s1 - s0); return; }
  p.box(e, s0, s1, y + h - 0.07, y + h, o - 0.04, o + 0.04, 4).bar(e, (s0 + s1) / 2, y + 0.08, y + 0.14, o, s1 - s0);
  const n = Math.max(1, Math.round((s1 - s0) / gap));
  for (let i = 0; i < n; i++) p.bar(e, s0 + ((i + 0.5) * (s1 - s0)) / n, y + 0.1, y + h - 0.05, o, 0.035);
}
function flight(p: Pen, e: Edge, sa: number, ya: number, sb: number, yb: number, o0: number, o1: number, s: Surf) {
  p.p(s);
  const quad = [at(e, sa, ya, o0), at(e, sb, yb, o0), at(e, sb, yb, o1), at(e, sa, ya, o1)];
  if (!p.near) { p.f(quad, 0, 1, 0).f(quad, 0, -1, 0); return; }
  const n = Math.max(2, Math.round(Math.abs(yb - ya) / 0.2)), d = sb > sa ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = sa + ((sb - sa) * i) / n, b = sa + ((sb - sa) * (i + 1)) / n, y = ya + ((yb - ya) * (i + 1)) / n;
    p.h(e, Math.min(a, b), Math.max(a, b), y, o0, o1, 1).h(e, Math.min(a, b), Math.max(a, b), y - 0.04, o0, o1, -1);
  }
  for (const o of [o0, o1]) {
    const q = [at(e, sa, ya - 0.15, o), at(e, sb, yb - 0.15, o), at(e, sb, yb + 0.12, o), at(e, sa, ya + 0.12, o)];
    p.f(q, e.nx, 0, e.nz).f(q, -e.nx, 0, -e.nz);
  }
  void d;
}
function shed(p: Pen, e: Edge, s0: number, s1: number, o0: number, y0: number, o1: number, y1: number, top: Surf, under: Surf, edge: Surf, t = 0.15) {
  p.p(top).f([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], e.nx * 0.3, 1, e.nz * 0.3);
  if (p.far) return;
  p.p(under).f([at(e, s0, y0 - t, o0), at(e, s1, y0 - t, o0), at(e, s1, y1 - t, o1), at(e, s0, y1 - t, o1)], 0, -1, 0);
  p.p(edge).q(e, s0, s1, y1 - t, y1, o1);
  for (const [s, d] of [[s0, -1], [s1, 1]]) p.f([at(e, s, y0, o0), at(e, s, y1, o1), at(e, s, y1 - t, o1), at(e, s, y0 - t, o0)], e.tx * d, 0, e.tz * d);
}

const KEY = 'c17691263';
const F0 = 2.4, FH = 2.75, T = F0 + 4 * FH, UP = 2.75, PAR = 1.0;
const WALL = sf(SURF.stucco, 0xcdb79c), BLOCK = sf(SURF.block_split, 0xc8c0b2), DARK = sf(SURF.metal, 0x45444a), BAND = sf(SURF.metal, 0x5d5c62);
const STRIP = sf(SURF.plain, 0x6a686e), RAIL = sf(SURF.plain, 0x8e8a8c), VOID = sf(SURF.plain, 0x141313), DECK = sf(SURF.membrane, 0x4a4b4f), LIGHT = sf(SURF.seam, 0xa39d93), SOFFIT = sf(SURF.wood, 0x9a8474), CONC = sf(SURF.concrete, 0x8c8a86);
const FRAME = 0x3a3a3e, GLASS = 0x7d93a6, COATED = 0x9fb8cc;

type Face = { w: Wall; e: Edge; c: number; front: boolean };
function faces(walls: Wall[]): Face[] {
  return walls.filter((w) => !w.ring && w.e.len > 20).map((w) => ({ w, e: w.e, c: w.e.len / 2, front: Math.abs(w.e.nz) > 0.7 }));
}
const layoutOf = (f: Face) => f.front ? { bay: [5.3, 8.8], log: [8.8, 13.0], d: 1.4 } : { bay: [0.5, 3.5], log: [3.5, 6.8], d: 0.6 };
const span = (f: Face, k: number, r: number[]): [number, number] => k > 0 ? [f.c + r[0], f.c + r[1]] : [f.c - r[1], f.c - r[0]];
const LOGD = 1.9;

function rail(p: Pen, e: Edge, s0: number, s1: number, y: number, o: number, solid = 0, from = 1) {
  const n = Math.max(2, Math.round((s1 - s0) / 1.05)), w = (s1 - s0) / n, edge = dim(RAIL, 0.82), mesh = sf(SURF.plain, 0x6c6a6e);
  if (p.far) { p.p(RAIL).q(e, s0, s1, y + 0.5, y + 1.0, o); return; }
  if (p.near) p.p(edge).box(e, s0, s1, y + 1.02, y + 1.07, o - 0.03, o + 0.03, 4); else p.p(edge).q(e, s0, s1, y + 1.0, y + 1.07, o);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + 0.04, b = a + w - 0.08, closed = (from > 0 ? i : n - 1 - i) < solid;
    if (closed) p.p(RAIL).q(e, a + 0.06, b - 0.06, y + 0.5, y + 0.9, o);
    p.p(mesh);
    const hi = closed ? 0.44 : 0.92;
    if (!p.near) { p.q(e, a, b, y + 0.14, y + 0.36, o); if (!closed) p.q(e, a, b, y + 0.62, y + 0.84, o); continue; }
    for (let y1 = 0.16; y1 < hi - 0.03; y1 += 0.06) p.q(e, a, b, y + y1, y + y1 + 0.028, o);
    p.p(edge);
    for (const yy of [0.1, 0.92]) p.q(e, a, b, y + yy, y + yy + 0.035, o + 0.006);
    for (const x of [a, b - 0.035]) p.q(e, x, x + 0.035, y + 0.1, y + 0.95, o + 0.006);
  }
  p.p(edge);
  if (p.near) for (let i = 0; i <= n; i++) p.bar(e, s0 + Math.min(s1 - s0 - 0.03, Math.max(0.03, i * w)), y, y + 1.02, o, 0.05);
}

function glassBay(p: Pen, e: Edge, s0: number, s1: number, y0: number, d: number, tag: string) {
  const top = y0 + 4 * FH;
  const g: Glaze = { w: s1 - s0 - 0.3, h: FH - 0.5, fh: FH, sill: 0.25, cols: 2, rows: 2, frame: FRAME, glass: COATED, fw: 0.07, recess: 0.04 };
  p.win('bay' + tag, e, s0, s1, y0, d, DARK, g, 1, 4);
  const L = across(e, s0, 0, d), R = across(e, s1, d, 0);
  const gs: Glaze = { ...g, w: d - 0.2, cols: 1 };
  p.win('bays' + tag, L, 0, d, y0, 0.001, DARK, gs, 1, 4).win('bays' + tag, R, 0, d, y0, 0.001, DARK, gs, 1, 4);
  p.p(DARK).b(e, s0 - 0.06, s1 + 0.06, y0 - 0.45, y0, 0, d + 0.06, 1).b(e, s0 - 0.06, s1 + 0.06, top, top + 0.22, 0, d + 0.06, 2);
  if (!p.far) for (let i = 1; i < 4; i++) p.b(e, s0 - 0.03, s1 + 0.03, y0 + i * FH - 0.22, y0 + i * FH + 0.22, 0, d + 0.05);
  const m = (s0 + s1) / 2;
  if (p.far) return;
  if (!p.near) {
    if (tag === 'f') for (let i = 0; i < 4; i++) p.q(e, s0, s1, y0 + (i + 0.5) * FH - 0.05, y0 + (i + 0.5) * FH + 0.05, d + 0.03);
    return;
  }
  p.b(e, s0 - 0.03, s0 + 0.15, y0, top, d - 0.15, d + 0.03, 3).b(e, s1 - 0.15, s1 + 0.03, y0, top, d - 0.15, d + 0.03, 3);
  p.b(e, m - 0.05, m + 0.05, y0, top, d, d + 0.04, 3);
  for (let i = 0; i < 4; i++) p.b(e, s0 + 0.1, s1 - 0.1, y0 + (i + 0.5) * FH - 0.05, y0 + (i + 0.5) * FH + 0.05, d, d + 0.05, 4);
  if (tag === 'f') for (let i = 0; i < 4; i++) for (const g2 of [L, R]) p.q(g2, 0, d, y0 + (i + 0.5) * FH - 0.05, y0 + (i + 0.5) * FH + 0.05, 0.02);
}

function loggia(p: Pen, e: Edge, s0: number, s1: number, y0: number, tag: string, k: number) {
  const top = y0 + 4 * FH, back = -LOGD + 0.02;
  p.hole(e, s0, s1, y0, top, LOGD, WALL);
  const X = (u: number, v: number): [number, number] => k > 0 ? [s0 + u, s0 + v] : [s1 - v, s1 - u];
  const L = s1 - s0, [d0, d1] = X(0.45, 1.35), [w0, w1] = X(1.45, L - 0.55);
  p.win('logd', e, d0, d1, y0, back, WALL, { w: d1 - d0, h: 2.25, fh: FH, sill: 0.02, frame: FRAME, glass: COATED, fw: 0.1 }, 1, 4);
  p.win('log' + tag, e, w0, w1, y0, back, WALL, { w: w1 - w0, h: 2.1, fh: FH, sill: 0.25, cols: 2, frame: FRAME, glass: COATED, fw: 0.07 }, 1, 4);
  for (let i = 0; i < 4; i++) {
    const y = y0 + i * FH;
    if (i) p.p(dim(WALL, 0.85)).b(e, s0, s1, y - 0.25, y, -LOGD, -0.05, 4);
    if (p.near) {
      const [lx] = X(L - 0.3, L - 0.3);
      p.p(sf(SURF.lamp, 0xffe8c0)).b(e, lx - 0.06, lx + 0.06, y + 1.9, y + 2.05, -LOGD, -LOGD + 0.08);
    }
    rail(p, e, s0, s1, y, -0.12, tag === 'f' ? 2 : 1, k);
  }
  if (!p.far) p.p(DARK).b(e, s0 - 0.2, s1 + 0.2, top, top + 0.25, 0, 0.12).b(e, s0 - 0.2, s0, y0, top, 0, 0.12, 3).b(e, s1, s1 + 0.2, y0, top, 0, 0.12, 3);
}

let TRIMS: KIT.Opening[] = [];
function stack(p: Pen, f: Face, key: string, s0: number, w: number, h: number, sill: number, y0: number, n: number, rows = 1) {
  p.win(key, f.e, s0, s0 + w, y0, 0.02, WALL, { w, h, fh: FH, sill, rows, frame: FRAME, glass: GLASS, recess: 0.1 }, 1, n);
  for (let i = 0; i < n; i++) { const y = y0 + i * FH + sill; TRIMS.push(KIT.opening(f.w, s0, s0 + w, y, y + h)); }
}
const slits = (p: Pen, f: Face, s: number, y0: number) => stack(p, f, 'slit', s - 0.25, 0.5, 1.5, 0.75, y0, 4);

function baseHoles(f: Face, B: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const k of [-1, 1]) {
    const [s0, s1] = span(f, k, [5.9, 8.7]), w = (s1 - s0) / 3;
    for (let i = 0; i < 3; i++) out.push([s0 + i * w + 0.25, s0 + (i + 1) * w - 0.25, B - 0.9, B + F0 - 0.6]);
    out.push([...span(f, k, OPEN), B - 0.9, B + F0 - 0.7]);
  }
  return out;
}
const OPEN = [9.2, 13.6];
function hole(p: Pen, e: Edge, s0: number, s1: number, y0: number, y1: number) {
  const wide = s1 - s0 > 1, d = wide ? 3.2 : 0.8, t = 0.3, [gx, gz] = pt2(e, (s0 + s1) / 2, -d / 2), lo = Math.max(y0 + 0.2, p.k.groundY(gx, gz) + 0.25);
  if (p.far) { p.p(VOID).q(e, s0, s1, y0, y1, -0.05); return; }
  p.p(sf(SURF.plain, wide ? 0x262524 : 0x1c1b1a)).q(e, s0, s1, y0, y1, -d);
  p.p(dim(BLOCK, 0.7)).c(e, s0, y0, y1, -t, 0, 1).c(e, s1, y0, y1, -t, 0, -1);
  p.p(dim(BLOCK, 0.5)).h(e, s0, s1, y1, -t, 0, -1);
  if (p.near || wide) p.p(sf(SURF.plain, 0x4a4846)).c(e, s0, y0, y1, -d, -t, 1).c(e, s1, y0, y1, -d, -t, -1).h(e, s0, s1, y1, -d, -t, -1).h(e, s0, s1, lo, -d, 0, 1);
  if (!wide || !p.near) return;
  const m = (s0 + s1) / 2;
  p.p(sf(SURF.concrete, 0x77746f)).box(e, m + 0.6, m + 1.0, lo, y1, -2.4, -2.0, 3);
  p.p(sf(SURF.lamp, 0xffe2b0)).h(e, m - 1.2, m - 0.2, y1 - 0.03, -2.0, -1.85, -1);
  p.p(sf(SURF.plain, 0x55524f)).q(e, s0, s1, y1 - 0.25, y1, -1.2);
}

function pave(p: Pen, e: Edge, s0: number, s1: number, o0: number, o1: number, lift = 0.08, flare = 0, ends = [lift, lift]) {
  const step = p.near ? 2 : 6, ns = Math.ceil((s1 - s0) / (step * 2)), no = Math.ceil((o1 - o0) / step);
  const P = (i: number, j: number): P3 => {
    const t = j / no, a = s0 - flare * t, b = s1 + flare * t, [x, z] = pt2(e, a + ((b - a) * i) / ns, o0 + (o1 - o0) * t);
    return [x, p.k.groundY(x, z) + (j === 0 ? ends[0] : j === no ? ends[1] : lift), z];
  };
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) p.f([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

const WALK0 = 5.15, WALK1 = 6.45, KERB = 11.45;

function drive(p: Pen, f: Face, B: number) {
  const o = p.k.doors.find((d) => d.main && d.room && d.seat);
  if (!o || !o.room || !o.seat) return;
  const { e, c } = f, [a, b] = o.room, d = o.seat, y1 = B + 2.08, g = o.ground;
  p.p(dim(CONC, 0.6)); pave(p, e, a, b, d, 0, 0.07);
  const u0 = o.s + 1.1, u1 = b - 0.05;
  p.p(VOID).q(e, u0, u1, g - 0.5, y1 - 0.05, d + 0.12);
  if (p.far) return;
  p.p(sf(SURF.plain, 0x2a2a2b)).q(e, u0, u1, g - 0.5, g + 0.35, d + 0.13);
  if (p.near) {
    p.p(sf(SURF.plain, 0x242423));
    for (const u of [0.3, 0.72]) { const x = u0 + (u1 - u0) * u; p.q(e, x - 0.14, x + 0.14, g + 0.2, y1 - 0.3, d + 0.14); }
    p.p(sf(SURF.lamp, 0xd8c8a8));
    for (const u of [0.15, 0.52, 0.88]) { const x = u0 + (u1 - u0) * u; p.q(e, x - 0.25, x + 0.25, y1 - 0.6, y1 - 0.55, d + 0.14); }
  }
  p.p(CONC); pave(p, e, a, b, 0, WALK0, 0.07, 0, [0.07, 0.04]);
  pave(p, e, a + 0.6, b - 0.6, WALK1, KERB, 0.07, 1.6, [0.04, 0.04]);
  p.p(sf(SURF.concrete, 0x3a3938));
  for (const z of [-1.6, -4.2]) p.box(e, c - 1.5, c - 1.1, g - 0.6, y1, z - 0.2, z + 0.2, 3);
  p.p(sf(SURF.concrete, 0x2c2b2a)).h(e, a, b, y1 - 0.01, d, 0, -1);
  if (p.near) {
    p.p(sf(SURF.concrete, 0x343332));
    for (const z of [-0.5, -3.1]) p.b(e, a, b, y1 - 0.22, y1, z - 0.2, z + 0.2, 5).f([at(e, a, y1 - 0.22, z - 0.2), at(e, b, y1 - 0.22, z - 0.2), at(e, b, y1, z - 0.2), at(e, a, y1, z - 0.2)], -e.nx, 0, -e.nz);
  }
  p.p(sf(SURF.lamp, 0xffe2b0));
  for (const u of [-1.5, 2]) for (const z of [-2, -4.5]) p.h(e, c + u - 0.5, c + u + 0.5, y1 - 0.03, z - 0.08, z + 0.08, -1);
}

function front(p: Pen, f: Face, B: number, south: boolean) {
  const { e, c } = f, y0 = B + F0, top = B + T, L = layoutOf(f);
  for (const k of [-1, 1]) {
    glassBay(p, e, ...span(f, k, L.bay), y0, L.d, 'f');
    loggia(p, e, ...span(f, k, L.log), y0, 'f', k);
    slits(p, f, c + k * 3.55, y0);
    stack(p, f, 'inner', span(f, k, [1.8, 3.0])[0], 1.2, 1.6, 0.65, y0, 3, 2);
    const [s0, s1] = span(f, k, [5.9, 8.7]), sw = (s1 - s0) / 3;
    p.p(dim(WALL, 0.95));
    let x = s0 - 0.1;
    for (let i = 0; i < 3; i++) { p.q(e, x, s0 + i * sw + 0.25, B - 0.9, y0 - 0.4, 0.012); x = s0 + (i + 1) * sw - 0.25; }
    p.q(e, x, s1 + 0.1, B - 0.9, y0 - 0.4, 0.012).q(e, s0 - 0.1, s1 + 0.1, y0 - 0.6, y0 - 0.4, 0.014);
    const [o0, o1] = span(f, k, OPEN);
    if (p.near) { p.p(dim(RAIL, 0.6)); for (let s = o0 + 0.15; s < o1; s += 0.16) p.q(e, s, s + 0.03, B - 0.9, B + 0.5, -0.5); p.q(e, o0, o1, B + 0.48, B + 0.54, -0.5); }
    const [v0, v1] = span(f, k, [15.2, 17.0]);
    p.p(sf(SURF.louver, 0x4a4846)).q(e, v0, v1, B - 0.3, B + 1.5, 0.02);
    const [r0, r1] = span(f, k, [4.3, c]);
    parapet(p, e, r0, r1, top);
    p.p(dim(WALL, 0.85)).c(e, c + k * 4.3, top, top + PAR, -0.3, 0, -k);
    const [t0, t1] = span(f, k, [1.9, 4.3]);
    rail(p, e, t0, t1, top, -0.15);
  }
  for (const h of baseHoles(f, B)) hole(p, e, ...h);
  if (!south) p.p(VOID).q(e, c - 3.4, c + 3.4, B + 0.3, y0 - 0.3, 0.02);
  p.p(STRIP).b(e, c - 1.8, c + 1.8, y0 - 0.1, top + 0.6, 0, 0.7);
  p.p(DARK).b(e, c - 1.9, c + 1.9, y0 - 0.45, y0 - 0.1, 0, 0.8, 1).b(e, c - 1.9, c + 1.9, top + 0.6, top + 0.8, 0, 0.8, 2);
  if (p.near) {
    p.p(dim(STRIP, 0.72));
    for (let s = c - 1.7; s < c + 1.7; s += 0.2) p.c(e, s, y0 - 0.1, top + 0.6, 0.7, 0.74, -1).q(e, s, s + 0.04, y0 - 0.1, top + 0.6, 0.74);
    for (let i = 1; i < 4; i++) p.q(e, c - 1.8, c + 1.8, y0 + i * FH, y0 + i * FH + 0.04, 0.75);
    p.p(sf(SURF.plain, 0x2a2a2c));
    for (let i = 0; i < 4; i++) for (const u of [-0.5, -0.25, 0.25, 0.5]) p.q(e, c + u - 0.06, c + u + 0.06, y0 + i * FH + 2.1, y0 + i * FH + 2.22, 0.75);
    p.p(sf(SURF.plain, 0xa02a24)).b(e, c - 0.08, c + 0.08, y0 + 0.9, y0 + 1.08, 0.74, 0.82);
  }
  const g0 = top + 0.8, g1 = top + UP;
  const gl: Partial<Glaze> = { frame: FRAME, glass: 0x4a5a68, rows: 2, lit: 0.3 };
  p.pane('head', e, c - 1.5, c + 1.5, g0, g1, 0.5, gl);
  p.pane('heads', across(e, c - 1.5, -3.5, 0.5), 0, 4, g0, g1, 0.001, { ...gl, cols: 2 });
  p.pane('heads', across(e, c + 1.5, 0.5, -3.5), 0, 4, g0, g1, 0.001, { ...gl, cols: 2 });
  p.p(DARK).h(e, c - 1.5, c + 1.5, g0, -3.5, 0.5, -1).box(e, c - 1.55, c + 1.55, g1, g1 + 0.12, -3.5, 0.55);
  p.p(WALL).b(e, c - 1.5, c + 1.5, top, g0, -3.5, -0.3, 3);
  if (!p.far) {
    p.p(sf(SURF.plain, 0x5e5c62));
    for (const u of [-1.5, -0.2, 0.2, 1.5]) p.box(e, c + u - 0.04, c + u + 0.04, g1 + 0.12, g1 + 1.9, 0.42, 0.5, 3);
    for (const y of [0.5, 1.2, 1.9]) p.box(e, c - 1.5, c + 1.5, g1 + y - 0.06, g1 + y, 0.42, 0.5, 4);
    for (const k of [-1, 1]) {
      const [a, b] = span(f, k, [0.24, 1.46]);
      p.p(RAIL);
      if (p.near) for (let y = g1 + 0.56; y < g1 + 1.84; y += 0.16) p.bar(e, (a + b) / 2, y, y + 0.12, 0.46, b - a);
      else p.box(e, a, b, g1 + 0.5, g1 + 1.84, 0.45, 0.47, 7);
    }
    p.p(DARK).b(e, c - 4.55, c - 4.45, y0, top, 0, 0.1, 3);
  }
  if (south) drive(p, f, B);
}

function parapet(p: Pen, e: Edge, s0: number, s1: number, y: number) {
  p.p(WALL).q(e, s0, s1, y, y + PAR, 0);
  p.f([at(e, s0, y, -0.3), at(e, s1, y, -0.3), at(e, s1, y + PAR, -0.3), at(e, s0, y + PAR, -0.3)], -e.nx, 0, -e.nz);
  p.p(dim(WALL, 0.9)).h(e, s0, s1, y + PAR, -0.3, 0);
}

function side(p: Pen, f: Face, B: number) {
  const { e, c } = f, y0 = B + F0, top = B + T, L = layoutOf(f);
  for (const k of [-1, 1]) {
    glassBay(p, e, ...span(f, k, L.bay), y0, L.d, 's');
    loggia(p, e, ...span(f, k, L.log), y0, 's', k);
    slits(p, f, c + k * 12.6, y0);
    stack(p, f, 'inner', span(f, k, [9.0, 10.2])[0], 1.2, 1.6, 0.65, y0, 4, 2);
  }
  p.p(sf(SURF.concrete, 0xa9a7a2)).q(e, 0, e.len, B - 1, y0 - 0.3, 0.012);
  p.p(sf(SURF.door, 0x6e6e70)).q(e, 2.2, 3.2, B, B + 2.0, 0.025);
  parapet(p, e, 0, e.len, top);
}

function penthouse(p: Pen, f: Face, B: number) {
  const { e, c } = f, y0 = B + T, y1 = y0 + UP, th = 0.28, roofY = y1 - th;
  const gl: Partial<Glaze> = { frame: FRAME, glass: COATED, cols: 2, bits: TRIM.transom };
  if (f.front) {
    const back = -2.0, inner = -7.3, court = -12.1, W = 15.6;
    p.p(WALL).q(e, c - W, c - 4, y0, roofY, back).q(e, c + 4, c + W, y0, roofY, back).c(e, c - 4, y0, roofY, -3.5, back, 1).c(e, c + 4, y0, roofY, -3.5, back, -1);
    const ring: [number, number][] = [[c - W, back], [c + W, back], [c + W, inner], [c + 10.5, inner], [c + 3.2, court], [c - 3.2, court], [c - 10.5, inner], [c - W, inner]];
    prism(p, e, ring, y0, roofY, 0);
    for (const k of [-1, 1]) {
      const [a, b] = span(f, k, [4.0, 17.0]);
      slab(p, e, a, b, roofY, y1, inner - 0.2, 1.5);
      const [g0, g1] = span(f, k, [5.6, 8.6]);
      p.p(WALL).b(e, g0 - 0.15, g1 + 0.15, y0, roofY, back, -0.1, 3);
      p.pane('ph', e, g0, g1, y0 + 0.15, roofY - 0.1, -0.08, gl);
      if (!p.far) p.p(DARK).q(e, g0, g1, roofY - 0.72, roofY - 0.64, -0.05).q(e, (g0 + g1) / 2 - 0.04, (g0 + g1) / 2 + 0.04, y0 + 0.15, roofY - 0.1, -0.05);
      if (p.near) {
        p.p(dim(SOFFIT, 0.8));
        for (let x = a + 0.4; x < b - 0.2; x += 0.6) p.h(e, x, x + 0.04, roofY - 0.01, back, 1.5, -1);
      }
      const [w0, w1] = span(f, k, [9.6, 12.6]);
      p.pane('phw', e, w0, w1, y0 + 0.2, roofY - 0.3, back + 0.02, gl);
      if (!p.far) p.p(DARK).box(e, c + k * 14.2 - 0.06, c + k * 14.2 + 0.06, y0, roofY, -0.5, -0.38, 3);
      if (p.near) for (let i = 0; i < 4; i++) { const s = c + k * 17.6, o = -1.5 - i * 1.4; p.p(sf(SURF.metal, 0xb8b8b4)).box(e, s - 0.4, s + 0.4, y0, y0 + 0.8, o - 0.4, o + 0.4, 2); }
    }
    slab(p, e, c - 4.0, c + 4.0, roofY, y1, inner - 0.2, -3.4);
    p.p(WALL).q(e, c - 4, c + 4, y0, roofY, -3.5);
    p.p(DECK).f([[c - 10.5, inner], [c + 10.5, inner], [c + 3.2, court], [c - 3.2, court]].map(([s, o]) => at(e, s, y1, o)), 0, 1, 0);
    p.p(WALL);
    const r2: [number, number][] = [[c + 10.5, inner], [c + 3.2, court], [c - 3.2, court], [c - 10.5, inner]];
    prism(p, e, r2, roofY, y1, -1, true);
  } else {
    const back = -2.4, inner = -9.2, W = 7.0;
    p.p(WALL).q(e, c - W, c + W, y0, roofY, back);
    prism(p, e, [[c - W, back], [c + W, back], [c + W, inner], [c - W, inner]], y0, roofY, 0);
    slab(p, e, c - W - 0.3, c + W + 0.3, roofY, y1, inner - 0.3, -1.2);
    for (const k of [-1, 1]) { const [a, b] = span(f, k, [1.5, 4.5]); p.pane('phw', e, a, b, y0 + 0.2, roofY - 0.3, back + 0.02, gl); }
  }
}

function slab(p: Pen, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  p.p(DARK).box(e, s0, s1, y0, y1, o0, o1, 3).p(DECK).h(e, s0, s1, y1, o0, o1, 1).p(SOFFIT).h(e, s0, s1, y0, o0, o1, -1);
}

function prism(p: Pen, e: Edge, ring: [number, number][], y0: number, y1: number, skip: number, open = false) {
  const n = open ? ring.length - 1 : ring.length;
  for (let i = 0; i < n; i++) {
    if (i === skip) continue;
    const a = ring[i], b = ring[(i + 1) % ring.length], g = edgeAB(pt2(e, a[0], a[1]), pt2(e, b[0], b[1]));
    p.q(g, 0, g.len, y0, y1);
  }
}

function gable(p: Pen, f: Face, B: number) {
  const { e, c } = f, y = B + T + 0.02, r = y + 1.9, W = 9.6, o0 = -0.3, om = -7.5, o1 = -15.6;
  p.p(LIGHT);
  p.f([at(e, c - W, y, o0), at(e, c + W, y, o0), at(e, c + W, r, om), at(e, c - W, r, om)], e.nx, 3, e.nz);
  p.f([at(e, c - W, y, o1), at(e, c + W, y, o1), at(e, c + W, r, om), at(e, c - W, r, om)], -e.nx, 3, -e.nz);
}

export default {
  id: 'osm:relation/17691263',
  style(st) {
    st.wall = WALL; st.parapet = 0; st.cornice = 0; st.bands = false; st.plinthH = 0; st.trimGiven = false;
    st.deck = sf(SURF.concrete, 0x9a958c);
    st.win = { ...st.win, mode: MODE.none };
    if (st.ground) { st.ground.wall = BLOCK; st.ground.h = F0; st.ground.win = { ...st.ground.win, mode: MODE.none }; }
  },
  arrange(city, model) {
    const d = model.detail![0];
    for (const o of model.doors ?? []) {
      o.rise = 0;
      if (o.seat) { const [x, z] = pt2(o.wall.e, o.s, o.seat); o.ground = Math.max(o.ground, city.groundY(x, z) + 0.06); o.h = Math.min(o.h, model.base + 2.08 - o.ground - 0.05); }
      for (const q of o.wall.fit?.panels ?? []) if (q.entered) q.y0 = o.ground - 0.5;
    }
    for (const f of faces(d.walls)) for (const k of [-1, 1]) { const [a, b] = span(f, k, layoutOf(f).log); carve(f.w, a, b, model.base + F0, model.base + T - 0.001); }
    for (const f of faces(d.walls)) if (f.front) for (const [a, b, y0, y1] of baseHoles(f, model.base)) carve(f.w, a, b, y0, y1);
  },
  draw(k) {
    if (k.index !== 0) return;
    const p = new Pen(k), B = k.model.base;
    TRIMS = [];
    for (const f of faces(k.detail.walls)) {
      const { e } = f, y0 = B + F0;
      if (p.far) p.p(BAND).q(e, 0, e.len, y0 - 0.3, y0, 0.04); else p.p(BAND).b(e, -0.05, e.len + 0.05, y0 - 0.3, y0, 0, 0.05);
      if (p.near) {
        const L = layoutOf(f), runs = [[0, f.c - L.log[1]], [f.c - L.bay[0], f.c + L.bay[0]], [f.c + L.log[1], e.len]];
        p.p(dim(WALL, 0.82));
        for (let i = 1; i <= 4; i++) for (const [a, b] of runs) p.q(e, a, b, y0 + i * FH - 0.02, y0 + i * FH + 0.02, 0.008);
      }
      if (p.near && f.front) {
        p.p(dim(BLOCK, 0.78));
        for (let y = B - 0.4; y < y0 - 0.35; y += 0.3) for (const k2 of [-1, 1]) for (const r of [[4.45, 5.8], [OPEN[1], f.c]]) p.q(e, ...span(f, k2, r), y, y + 0.025, 0.006);
      }
      if (f.front) front(p, f, B, e.nz > 0); else { side(p, f, B); gable(p, f, B); }
      penthouse(p, f, B);
    }
    if (p.near) KIT.surround(k, TRIMS, { sill: 'metal', head: false, casing: { width: 0.06, d: 0.05 }, color: DARK });
  },
} satisfies Site;
