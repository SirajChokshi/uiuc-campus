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

const KEY = 'c556890523';
const FH = 2.7, GD = 1.45, RUN = 3.2, OD = 4.3, SW = 2.6, SPAN = 12.7, RISE = 1.9, WRISE = 1.6, RK = 0.45, TH = 0.24, LOW = 5.3;
const STEEL = sf(SURF.plain, 0x1a1b1c), WHITE = sf(SURF.siding, 0xe8e8e4), BOARD = sf(SURF.plain, 0xe4e5e3), SOFF = sf(SURF.plain, 0xe6e4de), DOOR = sf(SURF.plain, 0x1f2123);
const TREAD = sf(SURF.wood, 0x7a6452), AC = sf(SURF.plain, 0xcfcfca), POSTC = sf(SURF.plain, 0xc4c8ca), DECK = sf(SURF.plain, 0x222426), CONC = sf(SURF.concrete, 0xa8a49c), LAMP = sf(SURF.lamp, 0xfff0d0);
const WALL = sf(SURF.concrete, 0xc8b49e);
const stairs = (L: number) => [0.9, L - 1.0 - SW];
const pitchOf = (main: boolean) => (main ? RISE : WRISE) / (SPAN / 2);
const eaveOf = (main: boolean) => (main ? GD + 0.3 : GD + 0.15);

function panel(p: Pen, g: Edge, pts: [number, number][], o: number) {
  const q = pts.map(([s, y]) => at(g, s, y, o));
  p.f(q, g.nx, 0, g.nz).f(q, -g.nx, 0, -g.nz);
}

function slab(p: Pen, e: Edge, s0: number, s1: number, o0: number, o1: number, Y: (o: number) => number, roof: Surf) {
  const Q = (d: number) => [at(e, s0, Y(o0) - d, o0), at(e, s1, Y(o0) - d, o0), at(e, s1, Y(o1) - d, o1), at(e, s0, Y(o1) - d, o1)];
  p.p(roof).f(Q(0), 0, 1, 0);
  if (!p.far) p.p(SOFF).f(Q(TH), 0, -1, 0);
}

function rake(p: Pen, e: Edge, s: number, o0: number, o1: number, Y: (o: number) => number, d: number) {
  if (p.far) return;
  p.p(SOFF).f([at(e, s, Y(o0) - TH, o0), at(e, s, Y(o1) - TH, o1), at(e, s, Y(o1) + 0.01, o1), at(e, s, Y(o0) + 0.01, o0)], e.tx * d, 0, e.tz * d);
  if (p.near) p.p(STEEL).f([at(e, s + d * 0.01, Y(o0) - 0.05, o0), at(e, s + d * 0.01, Y(o1) - 0.05, o1), at(e, s + d * 0.01, Y(o1) + 0.02, o1), at(e, s + d * 0.01, Y(o0) + 0.02, o0)], e.tx * d, 0, e.tz * d);
}

function gutter(p: Pen, e: Edge, s0: number, s1: number, o: number, y: number, d: number) {
  if (p.far) return;
  const a = Math.min(o, o + d * 0.13), b = Math.max(o, o + d * 0.13);
  p.p(STEEL).box(e, s0, s1, y - 0.16, y + 0.02, a, b, 1);
  p.p(SOFF);
  const Q = [at(e, s0, y - TH, o), at(e, s1, y - TH, o), at(e, s1, y - 0.16, o), at(e, s0, y - 0.16, o)];
  p.f(Q, e.nx * d, 0, e.nz * d);
}

function roofEdge(p: Pen, e: Edge, main: boolean) {
  const r = p.k.detail.roof, roof = p.k.detail.style.roof, L = e.len, k = pitchOf(main), c = -SPAN / 2;
  const W = (o: number) => r.eave - o * k, E = (o: number) => r.eave + (o + SPAN) * k;
  const ow = eaveOf(main), oe = -SPAN - RK, s0 = -RK, s1 = main ? L + RK : L;
  slab(p, e, s0, s1, 0, ow, W, roof);
  slab(p, e, s0, s1, -SPAN, oe, E, roof);
  for (const [a, b, s, d] of main ? [[-RK, 0, -RK, -1], [L, L + RK, L + RK, 1]] : [[-RK, 0, -RK, -1]]) {
    slab(p, e, a, b, c, 0, W, roof); slab(p, e, a, b, -SPAN, c, E, roof);
    rake(p, e, s, c, ow, W, d); rake(p, e, s, oe, c, E, d);
  }
  let g = s0;
  for (const [a, b] of [...(main ? stairs(L).map((x) => [x - 0.3, x + SW + 0.3]) : []), [s1, s1]]) { gutter(p, e, g, a, ow, W(ow), 1); g = b; } gutter(p, e, s0, s1, oe, E(oe), -1);
  if (p.near) {
    p.p(dim(SOFF, 0.82));
    for (let s = 0.6; s < L; s += 1.2) p.f([at(e, s, W(0) - TH - 0.01, 0), at(e, s + 0.03, W(0) - TH - 0.01, 0), at(e, s + 0.03, W(ow) - TH - 0.01, ow), at(e, s, W(ow) - TH - 0.01, ow)], 0, -1, 0);
  }
  if (!p.far) {
    p.p(STEEL);
    for (const s of main ? [0.3, L - 0.3] : [0.3]) {
      const y = E(oe) - TH, o = -SPAN - 0.08;
      p.box(e, s - 0.05, s + 0.05, p.k.model.base - 0.5, y - 0.4, o - 0.05, o + 0.05, 3);
      if (p.near) p.m.beam(at(e, s, y - 0.42, o), at(e, s, y + 0.02, oe - 0.06), 0.09);
    }
  }
}

function spout(p: Pen, e: Edge, s: number, B: number, y: number) {
  const o = OD + 0.14, f = OD + 0.42;
  p.p(STEEL).box(e, s - 0.05, s + 0.05, B + 0.1, y - 0.6, o - 0.05, o + 0.05, 3);
  if (!p.near) return;
  p.m.beam(at(e, s, y - 0.62, o), at(e, s, y - 0.32, f), 0.1);
  p.box(e, s - 0.05, s + 0.05, y - 0.35, y - 0.1, f - 0.05, f + 0.05, 3);
  p.m.beam(at(e, s, B + 0.14, o), at(e, s, B - 0.05, o + 0.3), 0.1);
  p.p(sf(SURF.plain, 0x45484a));
  for (const h of [1.2, 3.9]) p.b(e, s - 0.08, s + 0.08, B + h, B + h + 0.3, OD + 0.08, o + 0.07);
}

function stair(p: Pen, e: Edge, s0: number, B: number, top: number) {
  const s1 = s0 + SW, ow = eaveOf(true), o1 = OD + 0.36, y0r = top - ow * pitchOf(true), Y = (o: number) => y0r - (o - ow) * 0.16;
  const roof = p.k.detail.style.roof;
  slab(p, e, s0 - 0.3, s1 + 0.3, ow, o1, Y, roof);
  const ry = Y(OD) - TH;
  const g = across(e, s1, 0, OD);
  if (!p.far) {
    rake(p, e, s0 - 0.3, ow, o1, Y, -1); rake(p, e, s1 + 0.3, ow, o1, Y, 1);
    gutter(p, e, s0 - 0.32, s1 + 0.32, o1, Y(o1), 1);
    p.p(POSTC).box(e, s0, s1, ry - 0.3, ry + 0.03, OD - 0.08, OD + 0.08, 1);
    for (const s of [s0, s1]) for (const d of [-1, 1]) {
      const x = s + d * 0.07;
      p.f([at(e, x, Y(ow) - TH - 0.26, ow), at(e, x, ry - 0.26, OD), at(e, x, ry + 0.03, OD), at(e, x, Y(ow) - TH + 0.03, ow)], e.tx * d, 0, e.tz * d);
    }
    for (const s of [s0, s1]) spout(p, e, s, B, Y(o1));
  }
  for (let i = 0; i < 2; i++) {
    const y = B + i * FH, ym = y + FH / 2, y0 = ym - 0.35, y1 = ym + 1.05, f0 = GD + 0.1;
    p.p(WHITE);
    if (p.far) { p.box(e, s0, s1, y0, y1, RUN, OD, 2); continue; }
    p.box(e, s0, s1, y0, y1, OD - 0.06, OD);
    for (const s of [s0 + 0.03, s1 - 0.03]) p.box(e, s - 0.03, s + 0.03, y0, y1, RUN, OD - 0.06);
    panel(p, g, [[f0, i ? y - 0.3 : y + 0.05], [RUN, y0], [RUN, y1], [f0, y + 1.0]], SW - 0.03);
    if (p.near) {
      p.p(SOFF);
      p.m.beam(at(e, s0 + 0.03, y + 1.02, f0), at(e, s0 + 0.03, y1 + 0.02, RUN), 0.1);
      p.box(e, s0 - 0.02, s1 + 0.02, y1, y1 + 0.05, OD - 0.08, OD + 0.02);
      for (const s of [s0 + 0.03, s1 - 0.03]) p.box(e, s - 0.05, s + 0.05, y1, y1 + 0.05, RUN, OD - 0.08);
    }
    p.p(STEEL).h(e, s0, s1, ym, RUN, OD, 1).p(dim(TREAD, 0.7)).h(e, s0 + 0.06, s1 - 0.06, y0 + 0.08, RUN, OD - 0.06, -1);
    flight(p, g, f0, y, RUN, ym, SW / 2 + 0.05, SW - 0.08, TREAD);
    flight(p, g, RUN, ym, GD, y + FH, 0.08, SW / 2 - 0.05, TREAD);
    if (p.near) {
      p.p(dim(TREAD, 0.9));
      for (let s = s0 + 0.4; s < s1 - 0.2; s += 0.45) p.box(e, s - 0.03, s + 0.03, y0, y0 + 0.09, RUN, OD - 0.06, 5);
      for (const q of [SW / 2 + 0.35, SW - 0.35]) p.m.beam(at(g, f0, y - 0.1, q), at(g, RUN, ym - 0.1, q), 0.12);
      for (const q of [0.35, SW / 2 - 0.35]) p.m.beam(at(g, RUN, ym - 0.1, q), at(g, GD, y + FH - 0.1, q), 0.12);
    }
    p.p(POSTC);
    for (const q of [SW / 2 - 0.1, 0.1]) {
      panel(p, g, [[RUN, ym + 0.88], [GD, y + FH + 0.88], [GD, y + FH + 0.97], [RUN, ym + 0.97]], q);
      if (p.near) for (let j = 1; j < 9; j++) { const t = j / 9, o = RUN + (GD - RUN) * t, yy = ym + (FH / 2) * t; p.bar(g, o, yy, yy + 0.9, q, 0.04); }
    }
    if (i) pickets(p, e, s0 + SW / 2, s1, y, GD - 0.04, STEEL, 0.14);
    if (i) pickets(p, e, s0, s0 + SW / 2, y + FH, GD - 0.04, STEEL, 0.14);
  }
  p.p(POSTC);
  for (const s of [s0, s1]) {
    p.box(e, s - 0.08, s + 0.08, B - 0.6, ry + 0.03, OD - 0.08, OD + 0.08, 3);
    if (!p.far) p.box(e, s - 0.07, s + 0.07, B - 0.6, B + FH * 1.5 + 1.1, RUN - 0.07, RUN + 0.07, 2);
  }
}

function sleeve(p: Pen, e: Edge, s: number, y: number, d = 0.2) {
  if (p.far) return;
  p.p(AC).b(e, s - 0.3, s + 0.3, y, y + 0.38, 0, d);
  if (p.near) p.p(sf(SURF.louver, 0x8a8c8c)).q(e, s - 0.25, s + 0.25, y + 0.05, y + 0.33, d + 0.005);
}

function gable(p: Pen, e: Edge, top: number, rise: number, lo: number, under: number) {
  const L = e.len, c = L / 2, f = (s: number) => 1 - Math.abs(s - c) / c;
  const up = (s: number) => top + f(s) * rise;
  p.p(BOARD).f([at(e, 0, lo, 0.02), at(e, L, lo, 0.02), at(e, L, top, 0.02), at(e, c, up(c), 0.02), at(e, 0, top, 0.02)].filter((q, i) => lo < top - 0.01 || i !== 1), e.nx, 0, e.nz);
  if (p.far) return;
  p.p(dim(BOARD, 0.84));
  for (let s = 0.2; s < L - 0.1; s += p.near ? 0.2 : 0.8) p.q(e, s, s + 0.035, lo + f(s) * under, up(s) - TH + 0.02, 0.03);
}

function door(p: Pen, e: Edge, s: number, y: number) {
  p.p(DOOR).q(e, s - 0.46, s + 0.46, y, y + 2.05, 0.03);
  if (!p.near) return;
  p.p(STEEL).b(e, s - 0.54, s + 0.54, y + 2.05, y + 2.13, 0, 0.06).b(e, s - 0.54, s - 0.46, y, y + 2.05, 0, 0.06, 3).b(e, s + 0.46, s + 0.54, y, y + 2.05, 0, 0.06, 3);
  p.p(sf(SURF.plain, 0xb8b8b4)).b(e, s - 0.38, s - 0.31, y + 0.98, y + 1.05, 0.03, 0.1).q(e, s - 0.38, s - 0.31, y + 1.18, y + 1.25, 0.035);
}

function window1(p: Pen, w: Wall, s: number, y: number, trim: KIT.Opening[], wd = 1.15) {
  const e = w.e, a = s - wd / 2, b = s + wd / 2, c = y + 0.85, d = y + 2.15;
  p.pane('w' + wd, e, a, b, c, d, 0.025, { frame: 0xf2f2ee, rows: 2, fw: 0.08, recess: 0.12 });
  trim.push(KIT.opening(w, a, b, c, d));
  if (p.near) p.p(dim(WALL, 1.08)).b(e, a - 0.14, b + 0.14, c - 0.2, c - 0.09, 0, 0.1);
}

function ribs(p: Pen, e: Edge, y0: number, y1: number, gap: number, k = 0.8) {
  p.p(dim(WALL, k));
  for (let s = 0.1; s < e.len - 0.05; s += gap) p.q(e, s, s + gap * 0.25, y0, y1, 0.006);
}

function rack(p: Pen, e: Edge, s: number, o: number) {
  const [x, z] = pt2(e, s, o), y = p.k.groundY(x, z);
  p.p(sf(SURF.plain, 0xc0603a));
  for (let i = 0; i < 4; i++) {
    const c = s + i * 0.4, R = 0.3, n = 8, P = (j: number) => { const t = (j / n) * Math.PI * 2; return at(e, c, y + 0.42 + Math.sin(t) * R, o + Math.cos(t) * R); };
    for (let j = 0; j < n; j++) p.m.beam(P(j), P(j + 1), 0.04);
  }
  p.box(e, s - 0.1, s + 1.3, y + 0.1, y + 0.14, o - 0.02, o + 0.02, 6);
}

export default {
  id: 'osm:way/556890523',
  style(st) {
    st.plinthH = 0.2;
    st.wall = WALL;
    st.trim = SOFF;
    st.win = { ...st.win, mode: MODE.none }; st.bands = false;
  },
  arrange(_c, model) {
    for (const d of model.detail!) {
      for (const w of d.roof.walls) w.surf = BOARD;
      d.roof = { ...d.roof, eaves: d.roof.eaves.slice(0, 1).map((v) => ({ ...v, inner: true })) };
    }
  },
  draw(k) {
    const p = new Pen(k), B = k.model.base, main = k.mass.part === 0, top = k.mass.y1, n = main ? 3 : 2;
    const w = facing(k.detail.walls, -1, 0); if (!w) return;
    const e = w.e, L = e.len, st = main ? stairs(L) : [];
    const under = (o: number) => k.detail.roof.eave - o * pitchOf(main) - TH;
    if (!p.far) ribs(p, e, B + 0.2, top, p.near ? 0.13 : 0.5, 0.8);
    const trim: KIT.Opening[] = [], other: KIT.Opening[] = [];
    for (let i = 0; i < n; i++) {
      const y = B + i * FH;
      if (main) {
        for (const s of [1.0, 6.3, 9.6, 12.9]) window1(p, w, s, y, trim);
        for (const s of [4.6, 7.7, 11.2, 14.4]) if (i || (s !== 4.6 && s !== 11.2)) door(p, e, s, y);
        sleeve(p, e, 8.6, y + 1.8);
        if (!i && !p.far) p.p(sf(SURF.plain, 0xd8d8d4)).b(e, 5.25, 5.6, y + 1.1, y + 1.6, 0, 0.14);
      } else if (i) {
        sleeve(p, e, 0.7, y + 1.75); door(p, e, 1.9, y); window1(p, w, 3.7, y, trim, 1.1); door(p, e, 5.8, y);
      } else {
        sleeve(p, e, 0.7, y + 1.75); door(p, e, 1.9, y); door(p, e, 3.7, y); window1(p, w, 5.7, y, trim, 1.0);
        sleeve(p, e, 5.7, y + 1.72, 0.3);
        if (p.near) rack(p, e, 3.2, GD + 0.9);
      }
      if (p.near) {
        p.p(LAMP);
        for (const s of main ? [4.6, 7.7, 11.2] : [1.9]) {
          if (i < n - 1) p.h(e, s - 0.12, s + 0.12, y + FH - 0.21, 0.5, 0.74, -1);
          else p.f([at(e, s - 0.12, under(0.5) - 0.02, 0.5), at(e, s + 0.12, under(0.5) - 0.02, 0.5), at(e, s + 0.12, under(0.74) - 0.02, 0.74), at(e, s - 0.12, under(0.74) - 0.02, 0.74)], 0, -1, 0);
        }
      }
      if (!i) {
        if (!p.far) {
          const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.07, z]; }, m = Math.ceil(L / 2.5);
          p.p(CONC); for (let j = 0; j < m; j++) { const a = (L * j) / m, b = (L * (j + 1)) / m; p.f([P(a, 0), P(b, 0), P(b, GD + 0.1), P(a, GD + 0.1)], 0, 1, 0); }
        }
        continue;
      }
      p.p(DECK).b(e, 0, L, y - 0.26, y, 0, GD, 2);
      if (!p.far) p.p(dim(SOFF, 0.75)).h(e, 0, L, y - 0.2, 0, GD - 0.06, -1);
      if (p.near) { p.p(DECK); for (let x = 0.6; x < L; x += 1.2) p.b(e, x - 0.04, x + 0.04, y - 0.3, y - 0.2, 0, GD - 0.06, 1); }
      let s = 0;
      for (const [g0, g1] of [...st.map((a) => [a, a + SW]), [L, L]]) { pickets(p, e, s, g0, y, GD - 0.04, STEEL, 0.14); s = g1; }
      if (main) pickets(p, across(e, L, GD, 0), 0, GD, y, 0, STEEL); else pickets(p, across(e, 0, 0, GD), 0, GD, y, 0, STEEL);
    }
    roofEdge(p, e, main);
    if (!p.far) {
      p.p(STEEL);
      const posts = main ? [0.06, ...st.flatMap((a) => [a, a + SW]), 7.0, 10.45, L - 0.06] : [0.06, 1.3, 2.85, 4.8, L - 0.06];
      for (const s of posts) p.box(e, s - 0.06, s + 0.06, B - 0.6, under(GD) + 0.05, GD - 0.1, GD + 0.02, 3);
    }
    for (const a of st) stair(p, e, a, B, k.detail.roof.eave);
    KIT.surround(k, trim, { casing: { width: 0.09, d: 0.08, closed: true }, sill: false, head: false, color: STEEL });
    for (const o of k.detail.walls) {
      if (o === w) continue;
      if (!o.runs.some((r) => r.hide < B + 1)) {
        if (main && o.e.nz < -0.8) {
          gable(p, o.e, top, RISE, B + LOW, WRISE);
          sleeve(p, shift(o.e, 0.03), o.e.len - 1.8, top - 1.1, 0.35);
          if (p.near) p.p(dim(BOARD, 0.75)).b(o.e, o.e.len - 1.15, o.e.len - 1.03, top - 0.6, top - 0.35, 0.03, 0.12).q(o.e, o.e.len - 1.1, o.e.len - 1.08, B + LOW, top - 0.6, 0.04);
        }
        continue;
      }
      if (Math.abs(o.e.nz) > 0.8) gable(p, o.e, top, main ? RISE : WRISE, top, 0);
      const m = Math.max(1, Math.round(o.e.len / 4.2));
      if (!p.near) { p.win('far' + m, o.e, 0, o.e.len, B, 0.03, WALL, { w: 1.2, h: 1.25, fh: FH, sill: 0.9, frame: 0xe8e8e4, cols: 2 }, m, n); continue; }
      ribs(p, o.e, B + 0.2, top, 0.16, 0.86);
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const s = ((j + 0.5) * o.e.len) / m, y = B + i * FH + 0.9;
        p.pane('o', o.e, s - 0.6, s + 0.6, y, y + 1.25, 0.02, { frame: 0xe8e8e4, cols: 2, recess: 0.1 });
        other.push(KIT.opening(o, s - 0.6, s + 0.6, y, y + 1.25));
      }
    }
    KIT.surround(k, other, { sill: 'stone', head: { kind: 'stone', h: 0.15 }, casing: false, color: dim(WALL, 0.85) });
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const w = facing(k.detail.walls, -1, 0); if (!w) return;
    const B = k.model.base;
    for (const a of stairs(w.e.len)) k.m.ebox(w.e, a, a + SW, B - 0.6, B + 5.4, GD + 0.3, OD);
  },
} satisfies Site;
