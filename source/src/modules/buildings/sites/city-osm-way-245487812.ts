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

const KEY = 'c245487812';
const S0 = 6.0, S1 = 11.9, D = 3.5, IN = 1.25, L1 = 2.1, L2 = 4.45, PITCH = 2.5, Y0 = 0.05, EAVE = 1.15;
const BACK = S0 + 0.45, A = S0 + 1.3, F = S0 + 0.7, Z = S1 - 1.2, M = (IN + D) / 2;
const WOOD = sf(SURF.wood, 0xa06a52), POST = sf(SURF.wood, 0x7a756c), BOARD = sf(SURF.wood, 0x9a7c66), SCREEN = sf(SURF.wood, 0x8c6450), ROOF = sf(SURF.shingle, 0x6a605a), LAT = sf(SURF.plain, 0xb4b0a8);
const LAMP = sf(SURF.lamp, 0xffd9a0), TRIMC = sf(SURF.plain, 0x6e5a4c), CONC = sf(SURF.concrete, 0xa8a49c), DOORC = sf(SURF.door, 0x4a3a30);
const G: Partial<Glaze> = { frame: 0xd8d6d0, glass: 0x3e4a52, recess: 0.12 };
const SIDE: [number, number][] = [[0.15, 1.05], [L1 + 0.45, 1.35], [L2 + 0.4, 1.35]];

function trim(p: Pen, w: Wall, s: number, wd: number, y: number, h: number) {
  if (p.near) KIT.surround(p.k, KIT.opening(w, s - wd / 2, s + wd / 2, y, y + h), { sill: { kind: 'brick', h: 0.12, ext: 0.06 }, head: { kind: 'soldier', h: 0.16 }, casing: false });
}

function stack(p: Pen, key: string, w: Wall, s: number, wd: number, h: number, B: number, cols: number, rows: number, fine = true) {
  const y = B + Y0;
  p.win(key, w.e, s - wd / 2, s + wd / 2, y - 0.1, 0.02, p.k.detail.style.wall, { ...G, w: wd, h, fh: PITCH, sill: 0.1, cols, rows }, 1, 3);
  if (fine) for (let i = 0; i < 3; i++) trim(p, w, s, wd, y + i * PITCH, h);
}

function strip(p: Pen, e: Edge, a: number, ya: number, b: number, yb: number, w: number, o = 0) {
  const l = Math.hypot(b - a, yb - ya) || 1, ds = (-(yb - ya) / l) * w / 2, dy = ((b - a) / l) * w / 2;
  const q = [at(e, a - ds, ya - dy, o), at(e, b - ds, yb - dy, o), at(e, b + ds, yb + dy, o), at(e, a + ds, ya + dy, o)];
  p.f(q, e.nx, 0, e.nz).f(q, -e.nx, 0, -e.nz);
}

function lattice(p: Pen, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, gap = 0.24) {
  p.p(LAT);
  const W = s1 - s0, H = y1 - y0;
  if (!p.near) { p.p(dim(LAT, 0.8)).bar(e, (s0 + s1) / 2, y0, y1, o, W); return; }
  for (const d of [1, -1]) for (let t = -H; t < W; t += gap) {
    const a = Math.max(0, -t), b = Math.min(H, W - t - 0.05);
    if (b - a < 0.05) continue;
    const X = (u: number) => (d > 0 ? s0 + u : s1 - u);
    const q = [at(e, X(t + a), y0 + a, o), at(e, X(t + a + 0.05), y0 + a, o), at(e, X(t + b + 0.05), y0 + b, o), at(e, X(t + b), y0 + b, o)];
    p.f(q, e.nx, 0, e.nz).f(q, -e.nx, 0, -e.nz);
  }
}

function stairRail(p: Pen, e: Edge, sa: number, ya: number, sb: number, yb: number, o: number) {
  p.p(WOOD);
  strip(p, e, sa, ya + 0.94, sb, yb + 0.94, 0.09, o);
  if (p.near) for (let i = 0; i <= 8; i++) { const t = i / 8, y = ya + (yb - ya) * t; p.bar(e, sa + (sb - sa) * t, y, y + 0.92, o, 0.07); }
}

function rail(p: Pen, e: Edge, a: number, b: number, y: number, o: number, gap = 0.2) {
  if (!p.near) { p.p(WOOD).bar(e, (a + b) / 2, y + 0.86, y + 1.0, o, b - a).bar(e, (a + b) / 2, y + 0.35, y + 0.6, o, b - a); return; }
  p.p(WOOD).box(e, a, b, y + 0.92, y + 1.0, o - 0.06, o + 0.06, 4).bar(e, (a + b) / 2, y + 0.06, y + 0.14, o, b - a);
  const n = Math.max(1, Math.round((b - a) / gap));
  for (let i = 0; i < n; i++) p.bar(e, a + ((i + 0.5) * (b - a)) / n, y + 0.1, y + 0.95, o, 0.08);
}

function treads(p: Pen, e: Edge, sa: number, ya: number, sb: number, yb: number, o0: number, o1: number) {
  flight(p, e, sa, ya, sb, yb, o0, o1, WOOD);
  if (!p.near) return;
  const n = Math.max(2, Math.round(Math.abs(yb - ya) / 0.2)), d = sb > sa ? -1 : 1;
  p.p(dim(WOOD, 0.85));
  for (let i = 0; i < n; i++) { const y = ya + ((yb - ya) * (i + 1)) / n; p.c(e, sa + ((sb - sa) * i) / n, y - 0.06, y, o0, o1, d); }
}

function tower(p: Pen, e: Edge, B: number, top: number) {
  const g = B - 0.8, r0 = top - 0.05, r1 = top - 0.3;
  shed(p, e, S0 - 0.3, S1 + 0.3, 0.6, r0, D + 0.3, r1, ROOF, dim(POST, 0.8), TRIMC, 0.24);
  if (p.far) { p.p(WOOD).b(e, S0, S1, g, B + L2 + 1, 0, D, 2); return; }
  const under = (o: number) => r0 + ((r1 - r0) * (o - 0.6)) / (D - 0.3) - 0.22;
  p.p(POST);
  for (const s of p.near ? [S0 + 0.1, A, Z, S1 - 0.1] : [S0 + 0.1, S1 - 0.1]) for (const o of s === A || s === Z ? [D - 0.1] : [IN, D - 0.1]) p.box(e, s - 0.1, s + 0.1, g, under(o), o - 0.1, o + 0.1, 3);
  for (const o of p.near ? [IN, D - 0.1] : [D - 0.1]) p.box(e, S0, S1, under(o) - 0.24, under(o), o - 0.09, o + 0.09, 1);
  if (p.near) for (const s of [S0 + 0.1, S1 - 0.1]) p.box(e, s - 0.08, s + 0.08, under(D) - 0.22, under(D), 0, D, 1);
  if (p.near) for (let s = S0 + 0.7; s < S1 - 0.3; s += 0.75) {
    p.p(dim(POST, 0.7));
    const q = [at(e, s, under(IN), IN), at(e, s, under(D), D), at(e, s, under(D) - 0.16, D), at(e, s, under(IN) - 0.16, IN)];
    p.f(q, -e.tx, 0, -e.tz).f(q, e.tx, 0, e.tz);
  }
  for (const L of [L1, L2]) {
    const y = B + L, lo = y - 0.28;
    p.p(POST).b(e, BACK, S1, lo, y, 0, IN).b(e, Z, S1, lo, y, IN, D);
    if (L === L1) {
      p.b(e, S0, A, lo, y, IN, M).box(e, S0, S0 + 0.14, lo, y, M, D, 4);
    } else p.b(e, S0, A, lo, y, IN, D);
    p.bar(e, ((L === L1 ? S0 : A) + Z) / 2, lo, lo + 0.26, D - 0.06, Z - (L === L1 ? S0 : A));
    rail(p, across(e, BACK + 0.08, 0, IN), 0, IN, y, 0);
    rail(p, across(e, S0 + 0.08, IN, D), 0, D - IN, y, 0);
    rail(p, across(e, S1 - 0.08, D, 0), 0, D, y, 0, 0.26);
    for (const [a, b] of [[S0 + 0.2, A - 0.1], [Z + 0.1, S1 - 0.2]]) {
      const hi = y + 1.6;
      p.p(SCREEN).bar(e, (a + b) / 2, y, hi, D - 0.1, b - a);
      if (p.near) for (let t = a + 0.22; t < b - 0.1; t += 0.26) p.p(dim(SCREEN, 0.6)).bar(e, t, y, hi, D - 0.1 + 0.012, 0.03);
    }
    if (p.near || L === L1) rail(p, e, A, Z, y, D - 0.1, 0.3);
    if (L === L1) { if (p.near) rail(p, e, A, Z, y, IN, 0.3); }
    else if (p.near) {
      rail(p, across(e, A - 0.05, D, M), 0, D - M, y, 0, 0.3);
      rail(p, across(e, Z + 0.05, IN, D), 0, D - IN, y, 0, 0.3);
    }
    for (const s of [BACK + 0.8, S1 - 1.0]) {
      p.p(DOORC).q(e, s - 0.45, s + 0.45, y, y + 1.95, 0.03);
      if (p.near) p.p(TRIMC).b(e, s - 0.55, s + 0.55, y + 1.95, y + 2.05, 0, 0.06).b(e, s - 0.55, s - 0.45, y, y + 1.95, 0, 0.06, 3).b(e, s + 0.45, s + 0.55, y, y + 1.95, 0, 0.06, 3);
    }
    if (p.near) {
      p.p(LAMP);
      for (const s of [BACK + 1.7, S1 - 1.9]) p.b(e, s - 0.08, s + 0.08, y + 1.7, y + 1.9, 0, 0.14);
      const c = L === L1 ? B + L2 - 0.28 : under(M - 0.3) + 0.01;
      p.b(e, S0 + 0.6, S0 + 0.84, c - 0.12, c, M - 0.3, M - 0.06, 1);
    }
  }
  if (p.near) p.p(LAMP).b(e, BACK + 0.5, BACK + 0.74, B + L1 - 0.4, B + L1 - 0.28, 0.5, 0.74, 1);
  treads(p, e, F, B, Z, B + L1, M + 0.05, D - 0.22);
  treads(p, e, Z, B + L1, A, B + L2, IN + 0.1, M - 0.05);
  stairRail(p, e, F, B, Z, B + L1, D - 0.22);
  stairRail(p, e, Z, B + L1, A, B + L2, M - 0.05);
  stairRail(p, e, Z, B + L1, A, B + L2, IN + 0.1);
  lattice(p, across(e, BACK + 0.1, 0, IN), 0, IN, B - 0.1, B + L1 - 0.28, 0);
  lattice(p, across(e, S0 + 0.1, IN, M), 0, M - IN, B - 0.1, B + L1 - 0.28, 0);
  lattice(p, e, S0 + 0.1, S0 + 2.2, B - 0.1, B + L1 - 0.28, M, 0.3);
  if (p.near) p.p(LAT).box(e, S0 + 0.04, S0 + 0.16, B - 0.2, B + L1 - 0.28, M - 0.06, M + 0.06, 3);
}

function deepEave(p: Pen, e: Edge) {
  const r = p.k.detail.roof, H = (o: number) => { const [x, z] = pt2(e, e.len / 2, o); return r.heightAt(x, z); };
  const h0 = H(-0.2), slope = (H(-2.2) - h0) / 2, y0 = h0 - slope * 0.2 + 0.03, y1 = y0 - slope * EAVE, t = 0.2;
  shed(p, e, -0.4, e.len + 0.4, -0.1, y0 + slope * 0.1, EAVE, y1, ROOF, dim(TRIMC, 0.9), TRIMC, t);
  if (p.near) {
    p.p(LAMP);
    for (const s of [1.8, 4.6, 13.4, 16.4, 19.2]) { const Y = (o: number) => y0 - slope * o - t - 0.015; p.f([at(e, s - 0.12, Y(0.48), 0.48), at(e, s + 0.12, Y(0.48), 0.48), at(e, s + 0.12, Y(0.72), 0.72), at(e, s - 0.12, Y(0.72), 0.72)], 0, -1, 0); }
  }
}

const ground = (p: Pen, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return p.k.groundY(x, z); };

function walk(p: Pen, e: Edge, s0: number, s1: number, o0: number, o1: number, c = CONC, lift = 0.06) {
  const n = Math.ceil((s1 - s0) / (p.near ? 2.5 : 10));
  const P = (i: number, o: number): P3 => { const s = s0 + ((s1 - s0) * i) / n; return at(e, s, ground(p, e, s, o) + lift, o); };
  p.p(c);
  for (let i = 0; i < n; i++) p.f([P(i, o0), P(i + 1, o0), P(i + 1, o1), P(i, o1)], 0, 1, 0);
}

function bike(p: Pen, e: Edge, s: number, o: number, lean: number, c: number) {
  const b = edgeAB(pt2(e, s, o), pt2(e, s + lean, o + 1.7)), y = ground(p, e, s, o + 0.85) + 0.04, R = 0.33;
  p.p(sf(SURF.plain, 0x26282a));
  for (const w of [0.35, 1.4]) for (let i = 0; i < 10; i++) {
    const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2;
    strip(p, b, w + R * Math.cos(a0), y + R + R * Math.sin(a0), w + R * Math.cos(a1), y + R + R * Math.sin(a1), 0.05);
  }
  p.bar(b, 1.02, y + 0.86, y + 0.92, 0, 0.26).h(b, 0.5, 0.56, y + 1.0, -0.26, 0.26).h(b, 0.5, 0.56, y + 0.99, -0.26, 0.26, -1);
  p.p(sf(SURF.plain, c));
  for (const [a, ya, d, yd] of [[0.35, R, 0.53, 1.0], [0.56, 0.82, 0.98, 0.82], [0.6, 0.72, 0.85, 0.32], [0.85, 0.32, 1.0, 0.88], [0.85, 0.32, 1.4, R], [0.98, 0.8, 1.4, R]]) strip(p, b, a, y + ya, d, y + yd, 0.045);
}

export default {
  id: 'osm:way/245487812',
  style(st) { st.win = { ...st.win, mode: MODE.none }; st.plinthH = 0; st.bands = false; },
  arrange(_c, model) { for (const w of model.detail![0].roof.walls) w.surf = BOARD; },
  draw(k) {
    if (k.index !== 0) return;
    const p = new Pen(k), B = k.model.base, W = k.detail.walls, top = k.mass.y1;
    const S = facing(W, 0, 1), E = facing(W, 1, 0), N = facing(W, 0, -1), Wst = facing(W, -1, 0);
    if (E) {
      const e = E.e;
      deepEave(p, e);
      tower(p, e, B, top);
      if (!p.far) {
        walk(p, e, -7.6, e.len, 3.8, 5.0);
        walk(p, e, 1.0, S1, 0, 3.8, sf(SURF.gravel, 0x8a867e), 0.04);
        walk(p, e, S1, S1 + 1.2, 0, 3.8);
      }
      if (p.near) {
        bike(p, e, 3.9, 0.5, 0.3, 0x3f6f9a);
        bike(p, e, 5.0, 0.45, 0.4, 0x4c4a86);
      }
      for (const s of [4.1, 14.2, 18.2]) SIDE.forEach(([y, h], i) => {
        const Y = B + y;
        p.win('s' + (i ? 1 : 0), e, s - 0.75, s + 0.75, Y - 0.1, 0.02, k.detail.style.wall, { ...G, w: 1.5, h, fh: h + 0.2, sill: 0.1, cols: 2, rows: i ? 2 : 1 });
        if (s < 15) trim(p, E, s, 1.5, Y, h);
        if (p.near && s < 15) {
          const a = Y + h - (i ? 0.22 : 0.5), l = s - 1.42;
          p.p(sf(SURF.plain, 0xdcdcd6)).b(e, l, l + 0.56, a, a + 0.42, 0, 0.34);
          if (p.near) p.p(sf(SURF.louver, 0x8a8c8c)).q(e, l + 0.05, l + 0.51, a + 0.05, a + 0.37, 0.345);
        }
      });
      if (!p.far) {
        p.p(TRIMC).b(e, 0.12, 0.22, B + 0.1, top - 0.6, 0, 0.1, 3);
        p.m.beam(at(e, 0.17, top - 0.6, 0.05), at(e, 0.17, top - 0.4, EAVE - 0.1), 0.09);
        if (p.near) p.m.beam(at(e, 0.17, B + 0.14, 0.05), at(e, 0.5, B - 0.02, 0.9), 0.09);
      }
    }
    if (S) {
      stack(p, 'f', S, S.e.len - 2.2, 0.95, 1.2, B, 1, 2);
      if (!p.far) {
        const e = S.e, a = e.len - 1.5, y = B + 1.6, blue = sf(SURF.plain, 0x3a5a9a);
        p.p(sf(SURF.plain, 0xe8e8e6)).b(e, a, a + 1.15, y, y + 0.8, 0, 0.03);
        p.p(blue).q(e, a + 0.07, a + 1.08, y + 0.24, y + 0.4, 0.04).q(e, a + 0.8, a + 1.1, y + 0.52, y + 0.76, 0.04);
        if (p.near) p.q(e, a + 0.1, a + 0.7, y + 0.62, y + 0.68, 0.04).q(e, a + 0.1, a + 0.6, y + 0.5, y + 0.55, 0.04).q(e, a + 0.12, a + 1.03, y + 0.08, y + 0.12, 0.04);
      }
    }
    if (N) for (const s of [2.5, N.e.len - 2.5]) stack(p, 'f', N, s, 0.95, 1.2, B, 1, 2, false);
    if (Wst && !p.far) for (const s of [4, 10.3, 16.5]) stack(p, 'f', Wst, s, 0.95, 1.2, B, 1, 2, false);
    if (!p.far) for (const w of k.detail.roof.walls) {
      const e = w.e, q = w.pts.map(([x, y, z]) => [(x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, y]);
      const s0 = Math.min(...q.map((v) => v[0])), s1 = Math.max(...q.map((v) => v[0]));
      const upper = (s: number) => {
        let y = top;
        q.forEach(([a, ya], i) => { const [b, yb] = q[(i + 1) % q.length]; if (Math.abs(b - a) > 1e-3 && s >= Math.min(a, b) && s <= Math.max(a, b)) y = Math.max(y, ya + ((yb - ya) * (s - a)) / (b - a)); });
        return y;
      };
      p.p(TRIMC).b(e, s0, s1, top - 0.1, top + 0.06, 0, 0.06);
      p.p(dim(BOARD, 0.5));
      for (let s = s0 + 0.6; s < s1 - 0.6; s += p.near ? 0.3 : 1.2) p.q(e, s, s + 0.06, top + 0.06, upper(s + 0.03) - 0.05, 0.015);
    }
  },
  collide(k) {
    const E = facing(k.detail.walls, 1, 0); if (!E) return;
    const B = k.model.base;
    k.m.ebox(E.e, S0, S1, B + L1 - 0.28, B + L2 + 1, 0, D);
    k.m.ebox(E.e, BACK, BACK + 0.2, B - 0.8, B + L1, 0, IN);
    k.m.ebox(E.e, S0, S0 + 0.2, B - 0.8, B + L1, IN, M);
    k.m.ebox(E.e, S0, Z, B - 0.8, B + L1, M - 0.05, D);
  },
} satisfies Site;
