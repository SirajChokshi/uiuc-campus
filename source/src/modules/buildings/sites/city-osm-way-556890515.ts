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


const KEY = 'c556890515';
const FH = 3.0, OUT = 0.5;
const WHITE = sf(SURF.plain, 0xf0eee8), BLOCK = sf(SURF.block_split, 0x8f8b84), BAY = sf(SURF.siding, 0x9a9791), ROOF = sf(SURF.shingle, 0x6f7072);
const AC = sf(SURF.plain, 0xc9c6be), METAL = sf(SURF.membrane, 0xb4b4b0), CONC = sf(SURF.concrete, 0xb4b0a8), SIGN = sf(SURF.plain, 0x2f3a40), LAMP = sf(SURF.lamp, 0xfff0d0);
const G: Partial<Glaze> = { frame: 0xf0eee8, glass: 0x3e4a52, recess: 0.1 };

interface Bay { c: number; hw: number; rise: number }

function baysOn(k: MassSite, e: Edge): Bay[] {
  if (k.mass.part === 0 && e.nz < -0.8) {
    const s = (x: number) => e.a[0] - x;
    return [{ c: s(499.9), hw: 1.6, rise: 1.1 }, { c: s(491.3), hw: 1.6, rise: 1.1 }, { c: s(480.4), hw: 3.7, rise: 2.2 }, { c: s(471.4), hw: 1.7, rise: 1.1 }];
  }
  if (k.mass.part === 1 && e.nx > 0.8) return [{ c: e.a[1] + 733.4, hw: 3.8, rise: 2.3 }];
  return [];
}

const exposed = (w: Wall, top: number) => w.runs.filter((r) => r.hide < top - 1 && r.s1 - r.s0 > 0.3);

function glaze(p: Pen, list: KIT.Opening[], w: Wall, key: string, s: number, y: number, wd: number, h: number, o: number, cols: number, ac: boolean) {
  const e = w.e;
  p.pane(key, e, s - wd / 2, s + wd / 2, y, y + h, o + 0.02, { ...G, cols, rows: h > 1.8 ? 2 : 1 });
  list.push(KIT.opening(w, s - wd / 2, s + wd / 2, y, y + h, o));
  if (ac && p.near) {
    p.p(AC).b(e, s - 0.45, s + 0.45, y - 0.62, y - 0.24, o, o + 0.07, 2);
    p.p(sf(SURF.louver, 0x8a8a86)).q(e, s - 0.4, s + 0.4, y - 0.58, y - 0.28, o + 0.08);
  }
}

function crossGable(p: Pen, e: Edge, b: Bay, top: number) {
  const { c, hw, rise } = b, back = -rise / 0.3 - 0.6, ov = hw > 3 ? 0.3 : 0.2, f = OUT + ov;
  p.p(BAY).f([at(e, c - hw, top, OUT), at(e, c + hw, top, OUT), at(e, c, top + rise, OUT)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) {
    const x = c + d * (hw + ov), y = top - (rise * ov) / hw;
    const q = [at(e, x, y, f), at(e, c, top + rise + 0.04, f), at(e, c, top + rise + 0.04, back), at(e, x, y, back)];
    p.p(ROOF).f(q, e.tx * d, 2, e.tz * d);
    if (p.far) continue;
    p.p(dim(WHITE, 0.8)).f([at(e, x, y - 0.02, f), at(e, c, top + rise + 0.02, f), at(e, c, top + rise + 0.02, 0), at(e, x, y - 0.02, 0)], 0, -1, 0);
    p.p(WHITE).f([at(e, x, y, f + 0.01), at(e, c, top + rise + 0.04, f + 0.01), at(e, c, top + rise - 0.18, f + 0.01), at(e, x, y - 0.22, f + 0.01)], e.nx, 0, e.nz);
    p.q(e, Math.min(x, c + d * hw), Math.max(x, c + d * hw), y - 0.22, y, f);
    p.c(e, x, y - 0.22, y, 0, f, d);
  }
  if (p.near && hw > 3) {
    const v = Math.min(0.5, rise * 0.25), y = top + rise * 0.32;
    p.p(WHITE).q(e, c - v - 0.08, c + v + 0.08, y - 0.08, y + v * 1.3 + 0.08, OUT + 0.02);
    p.p(sf(SURF.louver, 0x77767a)).q(e, c - v, c + v, y, y + v * 1.3, OUT + 0.03);
  }
}

function bay(p: Pen, list: KIT.Opening[], w: Wall, b: Bay, B: number, top: number) {
  const e = w.e, a = b.c - b.hw, z = b.c + b.hw;
  p.p(BAY).b(e, a, z, B + 1.0, top, 0, OUT, 3);
  p.p(BLOCK).b(e, a - 0.04, z + 0.04, B - 1, B + 1.0, 0, OUT + 0.04, 2);
  if (!p.far) {
    p.p(WHITE).b(e, a - 0.02, a + 0.14, B + 1.0, top, OUT - 0.14, OUT + 0.02, 3).b(e, z - 0.14, z + 0.02, B + 1.0, top, OUT - 0.14, OUT + 0.02, 3);
    p.b(e, a - 0.03, z + 0.03, top - 0.25, top, 0, OUT + 0.03, 1);
    p.b(e, a - 0.03, z + 0.03, B + FH - 0.12, B + FH + 0.06, 0, OUT + 0.03);
  }
  crossGable(p, e, b, top);
  for (let i = 0; i < 3; i++) {
    const y = B + i * FH + 1.25;
    if (b.hw > 3) for (const d of [-1, 1]) glaze(p, list, w, 'pair', b.c + d * 1.65, y, 1.8, 1.35, OUT, 2, i > 0);
    else glaze(p, list, w, 'pair', b.c, y, 1.8, 1.35, OUT, 2, i > 0);
  }
}

function stretch(p: Pen, list: KIT.Opening[], w: Wall, s0: number, s1: number, B: number, top: number, doors: number[], plain: boolean) {
  const e = w.e, L = s1 - s0;
  let a = s0;
  p.p(BLOCK);
  for (const d of [...doors.filter((d) => d > s0 && d < s1).sort((m, n) => m - n), Infinity]) {
    const z = Math.min(s1, d - 0.85);
    if (z > a) { if (!p.near) p.q(e, a, z, B - 1, B + 0.95, 0.04); else p.b(e, a, z, B - 1, B + 0.95, 0, 0.04, 2); }
    a = d + 0.85;
  }
  if (L < 2.2 || plain) return;
  if (p.far) {
    const n = Math.max(1, Math.round(L / 3.6));
    p.win('far' + n + Math.round(L), e, s0, s1, B + 0.3, 0.05, p.k.detail.style.wall, { ...G, w: 1.4, h: 1.35, fh: FH, sill: 0.95 }, n, 3);
    return;
  }
  const n = Math.max(1, Math.round(L / (doors.length ? 4.2 : 6.4))), u = L / n;
  for (let j = 0; j < n; j++) {
    const c = s0 + (j + 0.5) * u;
    const spots: [number, number][] = u > 5.2 && !plain ? [[c - 1.2, 1.8], [c + 1.5, 1.0]] : u > 4.6 ? [[c - u / 4, 1.3], [c + u / 4, 1.3]] : [[c, 1.3]];
    for (const [s, wd] of spots) for (let i = 0; i < 3; i++) {
      if (doors.some((d) => Math.abs(d - s) < wd / 2 + 1.0)) continue;
      const y = B + i * FH + 1.25;
      if (y + 1.35 > top - 0.3) continue;
      glaze(p, list, w, 'w' + wd, s, y, wd, 1.35, 0, wd > 1.2 ? 2 : 1, i > 0 && wd > 1.2 && (j + i) % 2 === 0);
    }
  }
}

function walk(p: Pen, e: Edge, s: number, hw: number, o0: number, o1: number) {
  p.p(CONC);
  const n = 5, P = (x0: number, i: number): P3 => { const [x, z] = pt2(e, x0, o0 + ((o1 - o0) * i) / n); return [x, p.k.groundY(x, z) + (i < n ? 0.12 : 0.04), z]; };
  const low = (v: P3): P3 => [v[0], v[1] - 0.4, v[2]];
  for (let i = 0; i < n; i++) {
    p.f([P(s - hw, i), P(s + hw, i), P(s + hw, i + 1), P(s - hw, i + 1)], 0, 1, 0);
    for (const d of [-1, 1]) { const a = P(s + d * hw, i), b = P(s + d * hw, i + 1); p.f([a, b, low(b), low(a)], e.tx * d, 0, e.tz * d); }
  }
}

const CA = 487.0 - 464.9, CZ = 495.0 - 464.9, CD = 3.3;
const POSTS: [number, number][] = [[CA + 0.3, CD - 0.3], [CZ - 0.3, CD - 0.3]];

function gableRoof(p: Pen, e: Edge, c: number, hw: number, y: number, rise: number, o0: number, o1: number, ov: number, roof: Surf, face: Surf) {
  p.p(face).f([at(e, c - hw, y, o1), at(e, c + hw, y, o1), at(e, c, y + rise, o1)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) {
    const x = c + d * (hw + ov), lo = y - (rise * ov) / hw, f = o1 + ov;
    const q = (dy: number) => [at(e, x, lo + dy, f), at(e, c, y + rise + dy, f), at(e, c, y + rise + dy, o0), at(e, x, lo + dy, o0)];
    p.p(roof).f(q(0.12), e.tx * d, 2, e.tz * d);
    if (p.far) continue;
    p.p(dim(WHITE, 0.8)).f(q(0), 0, -1, 0);
    p.p(WHITE).f([at(e, x, lo + 0.12, f), at(e, c, y + rise + 0.12, f), at(e, c, y + rise - 0.08, f), at(e, x, lo - 0.08, f)], e.nx, 0, e.nz);
    p.c(e, x, lo - 0.06, lo + 0.12, o0, f, d);
  }
}

function court(p: Pen, e: Edge, B: number) {
  const y = B + 3.15;
  shed(p, e, CA, CZ, 0, y + 0.25, CD, y, METAL, dim(WHITE, 0.85), WHITE, 0.25);
  if (p.far) return;
  p.p(WHITE);
  for (const [s, o] of POSTS) p.box(e, s - 0.11, s + 0.11, B - 0.6, y - 0.15, o - 0.11, o + 0.11, 3);
  const [x, z] = pt2(e, (CA + CZ) / 2, 2), g = p.k.groundY(x, z);
  p.p(CONC).b(e, CA, CZ, g - 0.4, g + 0.04, 0, CD, 2);
}

function vent(p: Pen, e: Edge, top: number) {
  const c = e.len / 2, y = top + 0.7;
  p.p(WHITE).b(e, c - 0.5, c + 0.5, y, y + 1.05, 0, 0.05);
  p.p(sf(SURF.louver, 0x6f6e70)).q(e, c - 0.38, c + 0.38, y + 0.12, y + 0.93, 0.06);
}

const PW = 2.1, PD = 2.0, PH = 2.7, PR = 0.95;
const postsOf = (q: KIT.Porch) => [q.s0 + 0.3, q.s1 - 0.3];

function canopy(p: Pen, e: Edge, q: KIT.Porch) {
  const y = q.floor + PH, beam = y + 0.42, c = (q.s0 + q.s1) / 2, hw = (q.s1 - q.s0) / 2;
  gableRoof(p, e, c, hw, beam, PR, 0, q.depth, 0.2, ROOF, BAY);
  p.p(SIGN).b(e, q.s0, q.s1, y, beam, 0, q.depth, 3);
  if (p.far) return;
  p.p(dim(WHITE, 0.85)).h(e, q.s0, q.s1, y, 0, q.depth, -1);
  p.p(WHITE).b(e, q.s0 - 0.03, q.s1 + 0.03, beam - 0.06, beam + 0.02, 0, q.depth + 0.03, 1);
  for (const s of postsOf(q)) {
    const o = q.depth - 0.3;
    p.p(BLOCK).box(e, s - 0.26, s + 0.26, q.floor, q.floor + 0.95, o - 0.26, o + 0.26, 3);
    p.p(WHITE).box(e, s - 0.3, s + 0.3, q.floor + 0.95, q.floor + 1.05, o - 0.3, o + 0.3);
    p.box(e, s - 0.14, s + 0.14, q.floor + 1.05, y, o - 0.14, o + 0.14, 3);
  }
  if (p.near) p.p(LAMP).h(e, c - 0.25, c + 0.25, y - 0.02, 0.8, 1.3, -1);
  p.p(CONC).q(e, q.s0, q.s1, q.floor - 0.3, q.floor, q.depth + 0.012);
}

function entryBay(p: Pen, e: Edge, s: number, y: number, porch: KIT.Porch | null) {
  const top = p.k.mass.y1, hw = 2.3;
  p.p(BLOCK).q(e, s - hw, s - 0.75, y - 1, top, 0.05).q(e, s + 0.75, s + hw, y - 1, top, 0.05).q(e, s - 0.75, s + 0.75, y + 2.25, top, 0.05);
  if (porch) canopy(p, e, porch);
  if (p.far) return;
  p.p(BLOCK).c(e, s - hw, y - 1, top, 0, 0.05, -1).c(e, s + hw, y - 1, top, 0, 0.05, 1);
  p.p(WHITE).b(e, s - hw, s - hw + 0.16, y, top, 0.05, 0.09, 3).b(e, s + hw - 0.16, s + hw, y, top, 0.05, 0.09, 3);
  const sign = (x: number, yy: number, o: number, w: number, h: number) => {
    if (p.near) p.k.signs.push({ text: '1007', p: at(e, x, yy, o + 0.01), nx: e.nx, nz: e.nz, w, h, fg: 0xf4f1e8, bg: SIGN.c, serif: false, lit: true });
  };
  if (porch) sign(s, porch.floor + PH + 0.18, porch.depth, 1.7, 0.34);
  p.p(SIGN).b(e, s + 1.1, s + 1.8, y + 1.35, y + 1.67, 0.05, 0.1);
  sign(s + 1.45, y + 1.51, 0.1, 0.66, 0.28);
  const m0 = s - 2.0, m1 = s - 1.05, y0 = y + 0.95, y1 = y + 1.95;
  p.p(sf(SURF.plain, 0x2a2c2e)).b(e, m0, m1, y0, y1, 0.05, 0.32);
  const cols = p.near ? 4 : 1, rows = p.near ? 6 : 3, cw = (m1 - m0 - 0.06) / cols, rh = (y1 - y0 - 0.06) / rows;
  p.p(sf(SURF.plain, 0xb9bcbd));
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const x = m0 + 0.03 + i * cw, yy = y0 + 0.03 + j * rh;
    p.q(e, x + 0.012, x + cw - 0.012, yy + 0.012, yy + rh - 0.012, 0.325);
  }
  if (p.near) {
    p.p(sf(SURF.plain, 0x2a2c2e));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = m0 + 0.03 + (i + 1) * cw - 0.07, yy = y0 + 0.03 + (j + 0.5) * rh;
      p.q(e, x, x + 0.03, yy - 0.015, yy + 0.015, 0.33);
    }
  }
}

function entry(k: MassSite) {
  const d = KIT.mainDoor(k);
  if (!d) return;
  const e = d.wall.e;
  const porch = KIT.porch(k, d, { width: PW * 2, depth: PD, roof: 'none', stair: 2.4, rail: 'none', color: CONC, deck: CONC, base: CONC, steps: CONC });
  if (!k.col) entryBay(new Pen(k), e, d.s, d.ground + d.rise, porch);
  else if (porch) for (const s of postsOf(porch)) k.m.ebox(e, s - 0.26, s + 0.26, porch.floor, porch.floor + PH, porch.depth - 0.56, porch.depth - 0.04);
  const top = KIT.entrance(k, d, { kind: 'casing', transom: 0.3, color: WHITE });
  if (!porch) { KIT.stoop(k, d, { width: 2.6 }); KIT.hood(k, d, { kind: 'gable', y: top ?? undefined, depth: 1.4 }); }
}

export default {
  id: 'osm:way/556890515',
  style(st) { st.win = { ...st.win, mode: MODE.none }; st.plinthH = 0; st.bands = false; st.trim = WHITE; },
  arrange(city, model, reg) { KIT.prepare(city, model, reg, { doors: 'main', noSign: true }); },
  draw(k) {
    const p = new Pen(k), B = k.model.base, top = k.mass.y1;
    KIT.budget(k, k.mass.part === 0 ? [4200, 600, 100] : [1800, 250, 60]);
    entry(k);
    const front: KIT.Opening[] = [], rest: KIT.Opening[] = [];
    for (const w of k.detail.walls) {
      const e = w.e, bays = baysOn(k, e), doors = k.doors.filter((d) => d.wall === w).map((d) => d.s);
      const street = k.mass.part === 0 && e.nz < -0.8;
      for (const b of bays) bay(p, front, w, b, B, top);
      for (const r of exposed(w, top)) {
        let s = r.s0;
        const west = k.mass.part === 1 && e.nx < -0.8;
        if (west) { stretch(p, rest, w, r.s0, 16.5, B, top, doors, true); s = 16.5; }
        for (const b of [...bays, { c: r.s1, hw: 0, rise: 0 }]) {
          if (b.c - b.hw > s) stretch(p, street || bays.length ? front : rest, w, s, b.c - b.hw, B, top, doors, r.clear < 3);
          s = b.c + b.hw;
        }
        if (!p.far && r.clear > 3 && !west) {
          const cuts = street ? doors : [];
          let a = r.s0;
          for (const d of [...cuts, Infinity]) {
            const z = Math.min(r.s1, d - 2.3);
            if (z - a > 0.5) KIT.course(k, w, { y: B + FH - 0.03, h: 0.18, d: 0.05, color: WHITE, avoid: false, s0: a, s1: z });
            a = d + 2.3;
          }
        }
      }
      if (k.mass.part === 0 && e.nz > 0.8) court(p, e, B);
      if (!p.far && ((k.mass.part === 0 && Math.abs(e.nx) > 0.8) || (k.mass.part === 1 && e.nz > 0.8))) vent(p, e, top);
      if (street && !p.far) for (const d of doors) {
        walk(p, e, d, 1.1, 2.2, 6.1);
        glaze(p, front, w, 'stair', d, B + 6.3, 1.6, 2.1, 0.05, 2, false);
      }
      if (!p.far && !w.runs[0].own && w.runs[0].hide === -Infinity) p.p(WHITE).b(e, -0.02, 0.14, B + 0.95, top, 0, 0.03, 3);
    }
    KIT.surround(k, front, { casing: { width: 0.12, d: 0.07 }, sill: 'wood', head: { kind: 'cap', h: 0.16 }, color: WHITE });
    if (p.near) KIT.surround(k, rest, { casing: 0.1, sill: 'wood', head: false, color: WHITE });
    KIT.eaves(k, KIT.outerWalls(k), { frieze: 0.22, color: WHITE });
  },
  collide(k) {
    entry(k);
    for (const w of k.detail.walls) {
      for (const b of baysOn(k, w.e)) k.m.ebox(w.e, b.c - b.hw, b.c + b.hw, k.model.base - 0.5, k.mass.y1, 0, OUT);
      if (k.mass.part === 0 && w.e.nz > 0.8) {
        const B = k.model.base;
        for (const [s, o] of POSTS) k.m.ebox(w.e, s - 0.1, s + 0.1, B - 0.5, B + 3, o - 0.1, o + 0.1);
      }
    }
  },
} satisfies Site;
