import { cloneStyle } from './_api.ts';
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

const KEY = 'c556890524';
const G0 = 2.9, FH = 2.9;
const BLOCK = sf(SURF.block_split, 0xc2b6a0), ROOF = sf(SURF.shingle, 0x7e7064), FAS = sf(SURF.plain, 0xd9d3c6), AC = sf(SURF.plain, 0xc9c4b8);
const HOOD = sf(SURF.shingle, 0xa88c70), CONC = sf(SURF.concrete, 0xb4b0a8), BLUE = sf(SURF.plain, 0x2c5f8a), VOID = sf(SURF.plain, 0x151412), LAMP = sf(SURF.lamp, 0xfff0d0);
const G: Partial<Glaze> = { frame: 0xeeeeea, glass: 0x3e4a52, recess: 0.1 };

const SILL = 1.05, WH = 1.15, SWD = 1.3;
let TRIMS: KIT.Opening[] = [];
function trim(e: Edge, k: MassSite, s: number, w: number, B: number) {
  const wall = k.detail.walls.find((x) => x.e === e)!;
  for (let i = 0; i < 2; i++) { const y = B + G0 + i * FH + SILL; TRIMS.push(KIT.opening(wall, s - w / 2, s + w / 2, y, y + WH)); }
}
function slider(p: Pen, e: Edge, s: number, B: number) { trim(e, p.k, s, SWD, B); p.win('sl', e, s - SWD / 2, s + SWD / 2, B + G0, 0.02, p.k.detail.style.wall, { ...G, w: SWD, h: WH, fh: FH, sill: SILL, cols: 2 }, 1, 2); }
function narrow(p: Pen, e: Edge, s: number, B: number) { trim(e, p.k, s, 0.6, B); p.win('nw', e, s - 0.3, s + 0.3, B + G0, 0.02, p.k.detail.style.wall, { ...G, w: 0.6, h: WH, fh: FH, sill: SILL }, 1, 2); }
function sleeve(p: Pen, e: Edge, s: number, y: number) {
  if (p.far) return;
  p.p(AC).b(e, s - 0.36, s + 0.36, y, y + 0.32, 0, 0.1);
  if (p.near) p.p(sf(SURF.louver, 0x8d8a84)).q(e, s - 0.3, s + 0.3, y + 0.05, y + 0.27, 0.105);
}
function ac(p: Pen, e: Edge, s: number, B: number) { for (let i = 0; i < 2; i++) sleeve(p, e, s, B + G0 + i * FH + 0.58); }
function groundWin(p: Pen, w: Wall, s: number, y: number, wd = SWD) {
  p.pane('g' + wd, w.e, s - wd / 2, s + wd / 2, y, y + WH, 0.02, { ...G, cols: wd > 1 ? 2 : 1 });
  TRIMS.push(KIT.opening(w, s - wd / 2, s + wd / 2, y, y + WH));
}

const V0 = 1.05, V1 = 2.5, HY = 2.74;
function vents(w: Wall): [number, number][] {
  const L = w.e.len;
  if (Math.abs(w.e.nz) > 0.8) return [L * 0.27, L * 0.73].map((c) => [c - 1.9, c + 1.9]);
  if (w.e.nx > 0.8) return [[1.6, 5.6], [15.6, 19.0]];
  return [3, 10.5, 18, 25.5].map((s) => [s, s + 3.6]);
}
const decked = (w: Wall) => (w.style.ground?.win.frameW ?? 0) < 0;
const bays = (k: MassSite, w: Wall) => KIT.windows(k, w, { floor: 0 });
function vent(p: Pen, e: Edge, s0: number, s1: number, B: number) {
  const y0 = B + V0, y1 = B + V1, d = 1.4, t = 0.3;
  p.p(VOID).q(e, s0, s1, y0, y1, -d);
  p.p(dim(BLOCK, 0.75)).c(e, s0, y0, y1, -t, 0, 1).c(e, s1, y0, y1, -t, 0, -1);
  p.p(dim(BLOCK, 0.85)).h(e, s0, s1, y0, -t, 0, 1);
  p.p(dim(BLOCK, 0.5)).h(e, s0, s1, y1, -t, 0, -1);
  p.p(sf(SURF.plain, 0x2a2826)).c(e, s0, y0, y1, -d, -t, 1).c(e, s1, y0, y1, -d, -t, -1).h(e, s0, s1, y0, -d, -t, 1);
  p.p(sf(SURF.plain, 0x3a3835)).h(e, s0, s1, y1, -d, -t, -1);
  if (!p.far) {
    p.p(sf(SURF.plain, 0x4a4742)).q(e, s0, s1, y1 - 0.22, y1, -0.7);
    p.p(dim(BLOCK, 0.95)).b(e, s0 - 0.08, s1 + 0.08, y0 - 0.1, y0 + 0.01, 0, 0.08);
  }
}

function hood(p: Pen, e: Edge, s0: number, s1: number, y: number, d = 1.0, r = 0.62) {
  const i = Math.min(d, (s1 - s0) / 3);
  p.p(HOOD).f([at(e, s0, y, d), at(e, s1, y, d), at(e, s1 - i, y + r, 0), at(e, s0 + i, y + r, 0)], e.nx, 1, e.nz);
  p.f([at(e, s0, y, 0), at(e, s0, y, d), at(e, s0 + i, y + r, 0)], -e.tx, 1, -e.tz).f([at(e, s1, y, 0), at(e, s1, y, d), at(e, s1 - i, y + r, 0)], e.tx, 1, e.tz);
  if (p.far) { p.p(FAS).q(e, s0, s1, y - 0.16, y, d); return; }
  p.p(FAS).b(e, s0, s1, y - 0.16, y, 0, d, 3).p(dim(FAS, 0.75)).h(e, s0, s1, y - 0.16, 0, d, -1);
  if (p.near) p.p(dim(FAS, 1.06)).b(e, s0, s1, y - 0.12, y + 0.01, d, d + 0.1);
}

const GW = 1.45, GD = 1.35;
function entryGable(p: Pen, e: Edge, s: number, y: number, B: number) {
  const w = GW, d = GD, r = 0.95, wall = p.k.detail.style.wall;
  p.p(FAS);
  for (const k of [-1, 1]) { const c = s + k * (w - 0.12); p.box(e, c - 0.08, c + 0.08, B - 0.6, y - 0.15, d - 0.2, d - 0.04, 3); if (p.near) p.box(e, c - 0.11, c + 0.11, y - 0.28, y - 0.18, d - 0.23, d - 0.01, 1); }
  p.p(wall).f([at(e, s - w, y, d), at(e, s + w, y, d), at(e, s, y + r, d)], e.nx, 0, e.nz);
  p.p(HOOD);
  for (const k of [-1, 1]) {
    p.f([at(e, s + k * (w + 0.15), y - 0.1, 0), at(e, s + k * (w + 0.15), y - 0.1, d + 0.15), at(e, s, y + r + 0.05, d + 0.15), at(e, s, y + r + 0.05, 0)], e.tx * k, 1, e.tz * k);
    p.f([at(e, s + k * (w + 0.15), y - 0.1, d), at(e, s + k * (w + 0.15), y - 0.1, d + 0.15), at(e, s, y + r + 0.05, d + 0.15), at(e, s, y + r + 0.05, d)], -e.tx * k, -1, -e.tz * k);
    p.p(FAS).f([at(e, s + k * (w + 0.15), y - 0.1, d + 0.16), at(e, s, y + r + 0.05, d + 0.16), at(e, s, y + r - 0.12, d + 0.16), at(e, s + k * (w + 0.15), y - 0.27, d + 0.16)], e.nx, 0, e.nz).p(HOOD);
  }
  p.p(FAS).b(e, s - w, s + w, y - 0.18, y, 0, d, 1);
}

const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
function pave(p: Pen, e: Edge, s0: number, s1: number, o0: number, o1: number, lift = 0.06, flare = 0) {
  const step = p.near ? 1.3 : 3, ns = Math.ceil((s1 - s0) / (step * 1.6)), no = Math.ceil((o1 - o0) / step);
  const P = (i: number, j: number): P3 => { const t = j / no, a = s0 - flare * t, b = s1 + flare * t, s = a + ((b - a) * i) / ns, o = o0 + (o1 - o0) * t; return at(e, s, ground(p.k, e, s, o) + lift, o); };
  p.p(CONC);
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) p.f([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function handrail(p: Pen, e: Edge, pts: [number, number, number][]) {
  p.p(BLUE);
  const P = (q: [number, number, number], h: number) => at(e, q[0], q[1] + h, q[2]);
  for (let i = 1; i < pts.length; i++) for (const h of p.near ? [0.92, 0.52] : [0.92]) {
    const a = P(pts[i - 1], h), b = P(pts[i], h);
    if (p.near) p.m.beam(a, b, 0.05);
    else { const q: P3[] = [a, b, P(pts[i], h + 0.06), P(pts[i - 1], h + 0.06)]; p.f(q, e.nx, 0, e.nz).f(q, -e.nx, 0, -e.nz); }
  }
  for (const q of pts) p.box(e, q[0] - 0.025, q[0] + 0.025, q[1] - 0.05, q[1] + 0.94, q[2] - 0.025, q[2] + 0.025, 3);
}

const WALK = 4.75, KERB = 10.1;
function approach(k: MassSite, w: Wall, p?: Pen) {
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const e = w.e, s = d.s, y = d.ground + d.rise + 0.02, a = s - 1.6, b = s + 1.6, c = 16.6, o0 = 1.6;
  const y1 = ground(k, e, c, 0.8) + 0.08, y2 = ground(k, e, b + 0.7, 0.8), mid = (y + y2) / 2;
  const ramp = [at(e, c, y1, 0), at(e, a, y, 0), at(e, a, y, o0), at(e, c, y1, o0)];
  if (!p) {
    k.m.ebox(e, a, b, y - 1, y, 0, o0); k.m.faceTo(ramp, 0, 1, 0);
    k.m.faceTo([at(e, b, y, 0), at(e, b + 0.8, y2, 0), at(e, b + 0.8, y2, o0), at(e, b, y, o0)], 0, 1, 0);
    return;
  }
  p.p(CONC).b(e, a, b, y - 1, y, 0, o0, 2).f(ramp, 0, 1, 0);
  p.f([at(e, c, y1 - 1, o0), at(e, a, y - 1, o0), at(e, a, y, o0), at(e, c, y1, o0)], e.nx, 0, e.nz);
  p.b(e, b, b + 0.4, y - 1, mid, 0, o0, 2);
  if (p.far) return;
  pave(p, e, 14.0, c + 0.05, 0.02, o0, 0.07);
  pave(p, e, b + 0.4, b + 1.8, 0.05, WALK, 0.06);
  handrail(p, e, [[b - 0.5, y, o0 - 0.08], [b, y, o0 - 0.08], [b + 0.45, y2 + 0.1, o0 - 0.08]]);
  handrail(p, e, [[b - 0.5, y, 0.12], [b, y, 0.12], [b + 0.45, y2 + 0.1, 0.12]]);
}

function end(p: Pen, e: Edge, B: number) { for (const c of [e.len * 0.27, e.len * 0.73]) { slider(p, e, c - 0.9, B); slider(p, e, c + 0.9, B); } }

function gablet(p: Pen, e: Edge) {
  const r = p.k.detail.roof, c = e.len / 2, w = 1.5, o = -(c - w), y = r.top - 0.5, peak = r.top + 0.25;
  p.p(p.k.detail.style.wall).f([at(e, c - w, y - 0.2, o), at(e, c + w, y - 0.2, o), at(e, c, peak, o)], e.nx, 0, e.nz);
  p.p(ROOF);
  for (const k of [-1, 1]) p.f([at(e, c + k * (w + 0.3), y - 0.1, o + 0.2), at(e, c, peak + 0.05, o + 0.2), at(e, c, peak + 0.05, o - 4), at(e, c + k * (w + 0.3), y - 0.1, o - 4)], e.tx * k, 2, e.tz * k);
}

function garage(p: Pen, w: Wall, B: number) {
  const e = w.e, g = w.fit?.portals[0];
  for (const h of p.k.detail.hollows ?? []) {
    p.p(dim(BLOCK, 0.62));
    for (const l of h.sides) p.q(l.e, l.s0, l.s1, B - 1, h.top, 0.02);
    p.p(sf(SURF.concrete, 0x6e6b66));
    for (const r of h.roof) p.f(r.map(([x, z]): P3 => [x, h.top - 0.02, z]), 0, -1, 0);
    if (!g) continue;
    const m = (g.s0 + g.s1) / 2 + 1.0;
    p.p(BLOCK).box(e, m - 0.3, m + 0.3, B - 0.8, h.top, -0.6, -0.02, 3);
    if (p.far) continue;
    pave(p, e, g.s0, g.s1, -0.3, WALK, 0.06);
    pave(p, e, g.s0, g.s1, 6.35, KERB, 0.06, 0.8);
    if (!p.near) continue;
    p.p(LAMP);
    for (const s of [g.s0 + 2, g.s1 - 1.4]) p.h(e, s - 0.5, s + 0.5, h.top - 0.04, -3.6, -3.4, -1);
    p.p(sf(SURF.plain, 0xb8a24a));
    for (const s of [g.s0 + 3.3]) for (let o = -6.6; o < -1.5; o += 1.7) {
      const Y = (q: number) => { const [x, z] = pt2(e, s, q); return h.ground(x, z) + 0.06; };
      p.f([at(e, s - 0.05, Y(o), o), at(e, s + 0.05, Y(o), o), at(e, s + 0.05, Y(o + 1.7), o + 1.7), at(e, s - 0.05, Y(o + 1.7), o + 1.7)], 0, 1, 0);
    }
    p.p(sf(SURF.door, 0x5a5650)).q(e, g.s0 + 1.2, g.s0 + 2.2, B, B + 2.1, -6.95);
  }
}

export default {
  id: 'osm:way/556890524',
  style(st) {
    st.win = { ...st.win, mode: MODE.none }; st.bands = false; st.plinthH = 0; st.feat = new Set([...st.feat, 'no_porch']); st.trim = FAS;
    if (st.ground) { st.ground.wall = BLOCK; st.ground.h = G0; st.ground.win = { ...st.ground.win, floorH: G0, sill: 1.1, trimBits: 0, uneven: 0 }; st.ground.bay = 6.8; }
  },
  arrange(_c, model, reg) {
    const B = model.base, D = model.detail![0], W = D.walls;
    for (const w of W) if (w.style.ground?.win.mode && !decked(w)) { w.style.ground.win = { ...w.style.ground.win, mode: MODE.none }; reg(D, w.style); }
    for (const w of W) if (!w.ring && w.e.len > 8 && !decked(w)) for (const [a, b] of vents(w)) carve(w, a, b, B + V0, B + V1);
    const E = facing(W, 1, 0);
    if (E && decked(E) && E.style.ground) {
      E.style = cloneStyle(E.style);
      E.style.ground!.bay = 6.4;
      reg(model.detail![0], E.style);
    }
    const d = model.doors?.find((o) => o.main);
    if (d && decked(d.wall)) d.wall.fit?.cuts.push({ s0: d.s - 1.6, s1: d.wall.e.len, y0: B - 2, y1: B + G0, coat: BLOCK, blank: true });
  },
  draw(k) {
    if (k.index !== 0) return;
    const p = new Pen(k), B = k.model.base, W = k.detail.walls;
    TRIMS = [];
    const S = facing(W, 0, 1), N = facing(W, 0, -1), E = facing(W, 1, 0), Wst = facing(W, -1, 0);
    for (const w of [S, N, E, Wst]) {
      if (!w) continue;
      if (!decked(w)) for (const [a, b] of vents(w)) vent(p, w.e, a, b, B);
      else if (!p.far) for (const o of bays(k, w)) p.p(dim(BLOCK, 0.95)).b(w.e, o.s0 - 0.08, o.s1 + 0.08, o.y0 - 0.1, o.y0 + 0.01, 0, 0.08);
    }
    const hoods = (w: Wall) => {
      const at0 = decked(w) ? bays(k, w).map((o) => o.s) : [w.e.len * 0.27, w.e.len * 0.73];
      for (const c of at0) hood(p, w.e, Math.max(0.1, c - 2.5), Math.min(w.e.len - 0.1, c + 2.5), B + HY);
    };
    if (E) {
      const e = E.e, dd = k.doors.find((o) => o.main), door = dd?.s ?? 21.9, fy = dd ? dd.ground + dd.rise : B;
      garage(p, E, B);
      approach(k, E, p);
      hood(p, e, 0.3, e.len - 0.3, B + HY, 1.0, 0.62);
      entryGable(p, e, door, B + HY, B);
      p.pane('side', e, door - 1.35, door - 0.72, fy + 0.05, fy + 1.95, 0.02, { ...G, rows: 2 });
      KIT.entrance(k, dd, { kind: 'casing', color: FAS, head: 'none', width: 0.1 });
      if (!p.far) {
        p.p(FAS).b(e, door - 1.45, door - 1.35, fy, fy + 1.95, 0, 0.07, 3).b(e, door - 1.45, door + 0.72, fy + 1.95, fy + 2.06, 0, 0.09);
        if (p.near) p.p(sf(SURF.plain, 0x3a3c3e)).b(e, door + 0.85, door + 1.0, fy + 1.2, fy + 1.5, 0, 0.05);
      }
      groundWin(p, E, door + 2.6, B + 1.2);
      groundWin(p, E, 27.5, B + 1.2);
      for (const s of [8.5, 13.5, 18.5, 27.5]) slider(p, e, s, B);
      for (const s of [11, 16, 21.8, 24.2]) narrow(p, e, s, B);
      ac(p, e, 27.5, B); ac(p, e, 13.5, B);
    }
    if (S) {
      end(p, S.e, B); if (!p.far) gablet(p, S.e);
      hoods(S);
      if (p.near) k.signs.push({ text: '203', p: at(S.e, S.e.len / 2, B + G0 + FH + SILL + WH - 0.1, 0.03), nx: S.e.nx, nz: S.e.nz, w: 0.8, h: 0.32, fg: 0x2a2622, bg: k.detail.style.wall.c, serif: false, lit: false });
    }
    if (N) {
      end(p, N.e, B); if (!p.far) gablet(p, N.e);
      hoods(N);
    }
    if (Wst) {
      const e = Wst.e;
      for (const s of [5, 11, 17, 23, 28]) slider(p, e, s, B);
      for (const s of [8, 20]) narrow(p, e, s, B);
      hood(p, e, 0.3, e.len - 0.3, B + HY, 1.0, 0.62);
    }
    KIT.surround(k, TRIMS, { casing: { width: 0.08, d: 0.05 }, sill: 'wood', head: false, color: 0xeeeeea });
    KIT.eaves(k, KIT.outerWalls(k), { frieze: 0.2, color: FAS });
  },
  collide(k) {
    const E = k.index === 0 ? facing(k.detail.walls, 1, 0) : undefined, d = k.doors.find((o) => o.main);
    if (!E || !d) return;
    approach(k, E);
    for (const q of [-1, 1]) { const c = d.s + q * (GW - 0.12); k.m.ebox(E.e, c - 0.08, c + 0.08, k.model.base - 0.6, k.model.base + HY, GD - 0.2, GD - 0.04); }
  },
} satisfies Site;
