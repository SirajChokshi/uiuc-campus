
import { MODE, SURF, at, edgeAB, pt2, shade, type City, type Edge, type MassSite, type Model, type Site, type Surf, type Wall } from './_api.ts';

const sf = (c: number, s: number = SURF.plain): Surf => ({ s, c });
type Q = [number, number];
type R3 = [number, number, number];

class Pen {
  k: MassSite; e: Edge;
  constructor(k: MassSite, e: Edge) { this.k = k; this.e = e; }
  use(f: Surf) { this.k.m.paint(f); return this; }
  f(pts: R3[], ds: number, dy: number, dO: number) {
    const e = this.e;
    this.k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dO, dy, e.tz * ds + e.nz * dO);
  }
  front(a: number, b: number, y0: number, y1: number, o: number) { this.k.m.wall(this.e, a, b, y0, y1, a, y0, o); }
  poly(pts: Q[], o: number) { this.f(pts.map(([s, y]) => [s, y, o]), 0, 0, 1); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { this.f([[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], dir, 0, 0); }
  flat(a: number, b: number, y: number, o0: number, o1: number, dir = 1) { this.f([[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], 0, dir, 0); }
  box(a: number, b: number, y0: number, y1: number, o1: number, o0 = 0, under = true) {
    this.front(a, b, y0, y1, o1);
    if (this.k.col) { this.side(a, y0, y1, o0, o1, -1); this.side(b, y0, y1, o0, o1, 1); this.flat(a, b, y1, o0, o1); return; }
    if (this.k.lod >= 2 || (this.k.lod === 1 && o1 - o0 < 0.4)) return;
    this.side(a, y0, y1, o0, o1, -1); this.side(b, y0, y1, o0, o1, 1);
    this.flat(a, b, y1, o0, o1);
    if (under) this.flat(a, b, y0, o0, o1, -1);
  }
  post(s: number, o: number, y0: number, y1: number, w: number) {
    const h = w / 2;
    this.front(s - h, s + h, y0, y1, o + h);
    if (this.k.lod >= 2 && !this.k.col) return;
    this.side(s - h, y0, y1, o - h, o + h, -1); this.side(s + h, y0, y1, o - h, o + h, 1);
    if (!this.k.lod || this.k.col) this.f([[s - h, y0, o - h], [s + h, y0, o - h], [s + h, y1, o - h], [s - h, y1, o - h]], 0, 0, -1);
  }
  g(s: number, o: number) { return this.k.groundY(...pt2(this.e, s, o)); }
}

const TRIM = sf(0x3b2f26), TRIM2 = sf(0x2c241e), BOARD = sf(0xdccdae), GROOVE = sf(0xa39577), BOARD2 = sf(0xd3c4a5);
const RED = sf(0x6b2f27), RED2 = sf(0x55241e), RED3 = sf(0x7a3a30), BRASS = sf(0xb59a5a, SURF.metal), PAVE = sf(0xa8a398, SURF.concrete);
const CASE = sf(0xe6e2d8), LAMP = sf(0xc9c6bd, SURF.metal), GLOW = sf(0xffe2b0, SURF.lamp), UTIL = sf(0x9a9c9a, SURF.metal);
const X0 = 1319.9, X1 = 1329.6, X2 = 1332.2, ZN = -488.2, ZS = -466.8, ZW = -472.4;
const RISE = 5.4, WRISE = 2.8, OV = 0.4, DROP = 0.14, TH = 0.16, BAND0 = 3.0, BAND1 = 3.75;
const S = edgeAB([X0, ZS], [X2, ZS]), N = edgeAB([X1, ZN], [X0, ZN]), E = edgeAB([X1, ZS], [X1, ZN]), W = edgeAB([X0, ZN], [X0, ZS]);
const F = edgeAB([X2, ZS], [X2, ZW]), WN = edgeAB([X2, ZW], [X1, ZW]);
type Fit = NonNullable<Wall['fit']>;

const RUNS: [number, number, number, number, number][] = [[0, 0, 1, 4.0, 9.7], [1, 0, 1, 0, 2.2], [0, 1, 0, 6.3, 20.7], [0, -1, 0, 1.7, 19.7]];

function arrange(city: City, model: Model) {
  const like = model.detail?.[0]?.style.win;
  if (!like) return;
  RUNS.forEach(([part, nx, nz, a, b], index) => {
    const i = model.masses.findIndex((q) => q.part === part), d = model.detail?.[i];
    const w = d?.walls.find((v) => !v.ring && v.e.nx * nx + v.e.nz * nz > 0.9);
    if (!w) return;
    const n = Math.round((b - a) / 1.1), bw = (b - a) / n, y0 = model.base + BAND0, y1 = model.base + BAND1;
    const win = { ...like, mode: MODE.ribbon, floorH: y1 - y0, w: bw, h: y1 - y0 - 0.1, sill: 0.05, recess: 0.1, cols: 1, rows: 1, trim: TRIM.c, trimBits: 0, frame: TRIM.c, frameW: 0.06, group: 1, band: 0, fit: 1, uneven: 0, barred: true, base: model.base };
    const f: Fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
    f.cuts.push({ s0: a, s1: b, y0, y1 });
    f.panels.push({ src: {}, index, s0: a, s1: b, y0, y1, wall: TRIM, depth: 0, win, id: city.addStyle(win), rows: 1, n, bw, a, base: y0, pattern: 'ribbon', blank: false });
  });
}

function boards(P: Pen, c: number, hw: number, y: number, rise: number) {
  const k = P.k, sl = rise / hw, ext = OV, foot = y - DROP - TH, edge = (s: number) => y + rise - Math.abs(s - c) * sl;
  const a = c - hw - ext, b = c + hw + ext, lip = y - DROP;
  P.use(BOARD).poly([[a, foot], [b, foot], [b, lip], [c, y + rise], [a, lip]], OV);
  if (k.lod >= 2) return;
  P.use(TRIM2).flat(a, b, foot, 0, OV, -1);
  P.use(TRIM);
  for (const d of [-1, 1]) {
    const s = c + d * (hw + ext);
    P.poly([[s, lip - TH], [c, y + rise - TH], [c, y + rise + 0.02], [s, lip + 0.02]], OV + 0.02);
  }
  if (k.lod) return;
  const n = Math.round((b - a) / 0.24), pitch = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const s0 = a + i * pitch, s1 = s0 + pitch, top = (s: number) => Math.max(foot, (Math.abs(c - s) > hw ? y - ((Math.abs(c - s) - hw) / ext) * DROP : edge(s)) - TH);
    if (i % 3 === 1) { P.use(BOARD2).poly([[s0, foot], [s1, foot], [s1, top(s1)], [s0, top(s0)]], OV + 0.006); }
    if (i) { P.use(GROOVE).front(s0 - 0.016, s0 + 0.016, foot, top(s0), OV + 0.012); }
  }
}

function eave(P: Pen, roof: Surf, s0: number, s1: number, y: number, cap0 = false, cap1 = false) {
  const k = P.k, lo = y - DROP, u = lo - TH;
  P.use(roof).f([[s0, y, 0], [s1, y, 0], [s1, lo, OV], [s0, lo, OV]], 0, 1, DROP / OV);
  if (k.lod >= 2) return;
  P.use(TRIM).front(s0, s1, u, lo, OV);
  P.use(TRIM2).flat(s0, s1, u, 0, OV, -1);
  if (k.lod) return;
  P.use(TRIM);
  if (cap0) P.f([[s0, u, 0], [s0, u, OV], [s0, lo, OV], [s0, y, 0]], -1, 0, 0);
  if (cap1) P.f([[s1, u, 0], [s1, u, OV], [s1, lo, OV], [s1, y, 0]], 1, 0, 0);
}

function rake(P: Pen, roof: Surf, c: number, hw: number, y: number, rise: number) {
  const sl = rise / hw;
  P.use(roof);
  for (const d of [-1, 1]) P.f([[c + d * hw, y, 0], [c, y + rise, 0], [c, y + rise, OV], [c + d * hw, y, OV]], d * sl, 1, 0);
}

function clerestory(P: Pen, a: number, b: number, base: number, brick: Surf, endA = true, endB = true) {
  const k = P.k, y0 = base + BAND0, y1 = base + BAND1, top = k.mass.y1;
  if (k.lod >= 2) return;
  P.use(TRIM).front(a, b, y1 - 0.02, top, 0.03);
  const A = endA ? a - 0.08 : a, B = endB ? b + 0.08 : b;
  P.use(sf(shade(brick.c, 1.08), brick.s)).box(A, B, y0 - 0.13, y0 + 0.01, 0.09);
  if (k.lod) return;
  const n = Math.round((b - a) / 1.1);
  P.use(TRIM);
  for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n; P.box(s - 0.05, s + 0.05, y0, y1, 0.06, 0, false); }
  P.box(a, b, y0, y0 + 0.07, 0.06, 0, false); P.box(a, b, y1 - 0.07, y1, 0.06);
}

function spout(P: Pen, s: number, y: number) {
  if (P.k.lod) return;
  const g = P.g(s, 0.1), u = y - DROP - TH;
  P.use(TRIM).box(s - 0.05, s + 0.05, g - 0.2, u - 0.3, 0.12, 0.03, false);
  P.k.m.beam(at(P.e, s, u - 0.3, 0.08), at(P.e, s, u + 0.02, OV - 0.08), 0.09);
}

function glass(P: Pen, a: number, b: number, y0: number, y1: number, o: number) {
  const k = P.k, w = Math.round((b - a) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
  const id = k.kit.id(`elm|${w}|${h}`, { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: TRIM.c, trimBits: 0, frame: TRIM.c, frameW: 0.05, seed: 3, lit: 0.6, room: k.detail.style.win.room, band: 0, glass: 0x3a464e, group: 1, shutter: 0, accent: 0, lift: 0.9 });
  k.m.paint(TRIM, id, b - a).wall(P.e, a, b, y0, y1, 0, 0, o);
}

function entry(P: Pen) {
  const k = P.k, d = k.doors[0];
  if (!d || k.lod >= 2) return;
  const o = d.seat ?? -0.4, [r0, r1] = d.room ?? [d.s - 0.95, d.s + 0.95], fl = d.ground + d.rise + 0.06, head = d.ground + d.rise + d.h, top = k.mass.y1 - 0.1;
  const brick = k.detail.style.wall;
  P.use(PAVE).flat(r0, r1, fl, o, 0.05);
  P.use(brick); P.side(r0 + 0.01, fl - 0.3, top, o, 0, 1); P.side(r1 - 0.01, fl - 0.3, top, o, 0, -1);
  P.use(TRIM2).flat(r0, r1, top - 0.01, o, 0, -1);
  const t0 = head + 0.14, t1 = top - 0.06, c = d.s;
  glass(P, r0 + 0.1, c - 0.07, t0, t1, o + 0.03); glass(P, c + 0.07, r1 - 0.1, t0, t1, o + 0.03);
  P.use(TRIM).box(r0, r1, head, t0, o + 0.1, o);
  if (!k.lod) {
    P.box(c - 0.07, c + 0.07, t0, t1, o + 0.09, o, false);
    P.box(r0, r0 + 0.1, head, top, o + 0.09, o, false); P.box(r1 - 0.1, r1, head, top, o + 0.09, o, false);
  }
  const a = c - d.w / 2, lw = d.w / 2, y = d.ground + d.rise, L = o + 0.1;
  P.use(RED).front(a, c + lw, y, head, L + 0.02);
  for (let i = 0; i < 2; i++) {
    const m = a + lw * (i + 0.5);
    P.use(sf(0x8d9aa0, SURF.glass)).front(m - 0.06, m + 0.06, y + 1.22, y + 1.73, L + 0.04);
    if (k.lod) continue;
    for (const [p, q, u, v] of [[-0.28, 0.28, 1.85, 2.08], [-0.28, -0.05, 0.25, 1.08], [0.05, 0.28, 0.25, 1.08], [-0.3, -0.14, 1.2, 1.75], [0.14, 0.3, 1.2, 1.75]]) {
      P.use(RED2).front(m + p, m + q, y + u, y + v, L + 0.03);
      if (k.close) P.use(RED3).box(m + p + 0.035, m + q - 0.035, y + u + 0.035, y + v - 0.035, L + 0.045, L + 0.03);
    }
  }
  if (!k.lod) {
    P.use(RED2).box(c - 0.03, c + 0.03, y, head, L + 0.05, L, false);
    P.use(BRASS).box(c + 0.08, c + 0.13, y + 0.95, y + 1.15, L + 0.1, L + 0.02);
    for (const g of [-1, 1]) {
      const s = r1 - 0.25 + g * 0.14;
      P.use(LAMP); k.m.beam(at(P.e, r1 - 0.25, top - 0.02, -0.05), at(P.e, s, top - 0.2, 0.12), 0.13);
      P.use(GLOW).front(s - 0.05, s + 0.05, top - 0.27, top - 0.17, 0.19);
    }
  }
  k.castLight(at(P.e, c + 0.4, top - 0.5, 0.9), { intensity: 1.2, range: 8 });
  const n0 = r1 + 0.35, n1 = n0 + 0.62;
  P.use(TRIM2).box(n0, n1, fl + 0.85, fl + 2.15, 0.1);
  P.use(CASE).front(n0 + 0.06, n1 - 0.06, fl + 0.91, fl + 2.09, 0.11);
  if (!k.lod) {
    P.use(sf(0xb9b5ab)); for (let i = 0; i < 6; i++) P.front(n0 + 0.14, n1 - 0.14 - (i % 2) * 0.08, fl + 1.85 - i * 0.14, fl + 1.9 - i * 0.14, 0.115);
    P.use(TRIM2).box(n1 + 0.4, n1 + 0.8, fl + 1.25, fl + 1.5, 0.14);
    P.f([[n1 + 0.38, fl + 1.5, 0.18], [n1 + 0.82, fl + 1.5, 0.18], [n1 + 0.82, fl + 1.62, 0], [n1 + 0.38, fl + 1.62, 0]], 0, 1, 1);
  }
}

function apron(P: Pen) {
  const k = P.k, on = (s: number, o: number, up = 0.1): R3 => [s, P.g(s, o) + up, o];
  const a = -0.6, b = 5.2, end = 4.6, n = k.lod ? 1 : 3;
  P.use(PAVE);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n, o0 = (end * j) / n, o1 = (end * (j + 1)) / n;
    P.f([on(s0, o0), on(s1, o0), on(s1, o1), on(s0, o1)], 0, 1, 0);
  }
  if (k.lod) return;
  for (const [s, g] of [[a, -1], [b, 1]]) for (let j = 0; j < n; j++) {
    const o0 = (end * j) / n, o1 = (end * (j + 1)) / n;
    P.f([on(s, o0), on(s, o1), on(s + g * 0.3, o1, -0.15), on(s + g * 0.3, o0, -0.15)], g, 1, 0);
  }
}

function draw(k: MassSite) {
  const base = k.model.base, y = k.mass.y1, brick = k.detail.style.wall;
  for (const [part, nx, nz, a, b] of RUNS) {
    if (part !== k.mass.part) continue;
    const w = k.detail.walls.find((v) => !v.ring && v.e.nx * nx + v.e.nz * nz > 0.9);
    if (w) clerestory(new Pen(k, w.e), a, b, base, brick, !(part === 1), !(part === 0 && nz === 1));
  }
  if (k.mass.part === 1) {
    const P = new Pen(k, F);
    apron(P); entry(P);
    return;
  }
  const roof = k.detail.style.roof, hw = (X1 - X0) / 2, ww = (ZS - ZW) / 2, len = ZS - ZN, wing = X2 - X1, sl = RISE / hw;
  const Ps = new Pen(k, S), Pn = new Pen(k, N), Pe = new Pen(k, E), Pw = new Pen(k, W), Pf = new Pen(k, F), Pq = new Pen(k, WN);
  rake(Ps, roof, hw, hw, y, RISE); rake(Pn, roof, hw, hw, y, RISE);
  boards(Ps, hw, hw, y, RISE); boards(Pn, hw, hw, y, RISE);
  eave(Pw, roof, -OV, len + OV, y);
  eave(Pe, roof, 2 * ww, len + OV, y);
  const back = -wing - WRISE / sl;
  Pf.use(roof);
  for (const d of [-1, 1]) Pf.f([[ww + d * ww, y, OV], [ww, y + WRISE, OV], [ww, y + WRISE, back], [ww + d * ww, y, -wing]], d * (WRISE / ww), 1, 0);
  boards(Pf, ww, ww, y, WRISE);
  eave(Ps, roof, 2 * hw, 2 * hw + wing + OV, y);
  eave(Pq, roof, -OV, wing, y);
  if (!k.lod) k.m.paint(sf(shade(roof.c, 0.85))).beam(at(F, ww, y + WRISE - 0.03, OV), at(F, ww, y + WRISE - 0.03, back), 0.24);
  spout(Ps, 2 * hw - 0.1, y); spout(Pe, len - 0.25, y); spout(Pe, 2 * ww + 0.3, y); spout(Pw, 0.25, y); spout(Pw, len - 0.25, y);
  if (!k.lod) { const g = Pq.g(0.5, 0.3); Pq.use(UTIL).box(0.2, 0.75, g - 0.2, g + 0.75, 0.45, 0.1, false); }
}

export default { id: 'osm:way/1549475876', keepCorrections: true, arrange, draw } satisfies Site;
