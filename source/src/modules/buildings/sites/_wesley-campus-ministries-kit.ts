import { MODE, ROOM, SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Win, type XZ } from './_api.ts';

export const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const STONE = sf(0xd8d0bf, SURF.stone);
export const TRIM = sf(0xddd6c6, SURF.dressed);
export const CARVE = sf(0xc9c1b0, SURF.dressed);
export const REVEAL = sf(0xcfc8b8, SURF.dressed);
export const PLINTH = sf(0xc6bfb0, SURF.dressed);
export const SLATE = sf(0x80858a, SURF.slate);
export const DECK = sf(0xa9a8a3, SURF.membrane);
export const LEAD = sf(0x6f7375, SURF.metal);
export const IRON = sf(0x2a2a2b, SURF.metal);
export const PIPE = sf(0x3a3634, SURF.metal);
export const FRAME = sf(0x2f2d2a, SURF.metal);
export const GLOW = sf(0xffc98a, SURF.lamp);
export const BRASS = sf(0xa88a4c, SURF.metal);

export class Pen {
  readonly k: MassSite; readonly b: MeshBuf; readonly base: number; readonly lod: number; readonly close: boolean; readonly near: boolean;
  constructor(k: MassSite) { this.k = k; this.b = k.m; this.base = k.model.base; this.lod = k.lod; this.close = k.close; this.near = k.lod === 0; }
  use(s: Surf) { this.b.paint(s, 0, s === STONE || s === PLINTH ? this.k.gr : 0); return this; }
  on(e: Edge) { return new W(this, e); }
  face(p: P3[], n: P3) { this.b.faceTo(p.map(([x, y, z]): P3 => [x, y + this.base, z]), n[0], n[1], n[2]); }
  box(x0: number, x1: number, z0: number, z1: number, h0: number, h1: number, under = false) {
    this.b.box((x0 + x1) / 2, this.base + h0, (z0 + z1) / 2, x1 - x0, h1 - h0, z1 - z0, 1, 0, under ? 0 : 1);
  }
  beam(a: P3, c: P3, w: number) { this.b.beam([a[0], a[1] + this.base, a[2]], [c[0], c[1] + this.base, c[2]], w); }
  ground(x: number, z: number) { return this.k.groundY(x, z) - this.base; }
}

const GLASS_H = [1.0, 1.4, 1.8, 2.3];
const GW = 0.55, GBAY = 0.85, GSILL = 0.9, GFH = 4.2;

export class W {
  readonly p: Pen; readonly e: Edge;
  constructor(p: Pen, e: Edge) { this.p = p; this.e = e; }
  get b() { return this.p.b; }
  get len() { return this.e.len; }
  use(s: Surf) { this.p.use(s); return this; }
  P(s: number, h: number, o = 0): P3 { return at(this.e, s, this.p.base + h, o); }
  xz(s: number, o = 0): XZ { return pt2(this.e, s, o); }
  t(v: number) { const e = this.e; return Math.abs(e.tx) > 0.5 ? (v - e.a[0]) / e.tx : (v - e.a[1]) / e.tz; }
  g(s: number, o = 0.5) { const [x, z] = this.xz(s, o); return this.p.ground(x, z); }
  u0() { return this.e.a[0] * this.e.tx + this.e.a[1] * this.e.tz; }

  quad(s0: number, s1: number, h0: number, h1: number, o = 0) {
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    const y = this.p.base;
    this.b.wall(this.e, s0, s1, y + h0, y + h1, this.u0() + s0, y + h0, o);
  }
  poly(pts: P3[], n: P3 = [0, 0, 1]) {
    const e = this.e;
    this.b.faceTo(pts.map(([s, h, o]) => this.P(s, h, o)), e.tx * n[0] + e.nx * n[2], n[1], e.tz * n[0] + e.nz * n[2]);
  }
  flat(pts: XZ[], o = 0) { this.poly(pts.map(([s, h]): P3 => [s, h, o])); }
  side(s: number, h0: number, h1: number, o0: number, o1: number, k: number) {
    this.poly([[s, h0, o0], [s, h0, o1], [s, h1, o1], [s, h1, o0]], [k, 0, 0]);
  }
  shelf(s0: number, s1: number, h: number, o0: number, o1: number, k = 1) {
    this.poly([[s0, h, o0], [s1, h, o0], [s1, h, o1], [s0, h, o1]], [0, k, 0]);
  }
  box(s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, skip = 0) {
    if (s1 < s0) [s0, s1] = [s1, s0];
    if (s1 - s0 < 1e-3 || h1 - h0 < 1e-3) return;
    this.quad(s0, s1, h0, h1, o1);
    if (!(skip & 2)) this.shelf(s0, s1, h1, o0, o1, 1);
    if (!(skip & 1)) this.shelf(s0, s1, h0, o0, o1, -1);
    if (!(skip & 4)) { this.side(s0, h0, h1, o0, o1, -1); this.side(s1, h0, h1, o0, o1, 1); }
  }
  run(s0: number, s1: number, h: number, prof: XZ[], ends = true) {
    if (s1 - s0 < 1e-3) return;
    if (!this.p.near) {
      const d = Math.max(...prof.map((q) => q[0]));
      this.box(s0, s1, h + prof[0][1], h + prof[prof.length - 1][1], 0, d, ends ? 0 : 4);
      return;
    }
    for (let i = 0; i + 1 < prof.length; i++) {
      const [a, y] = prof[i], [c, z] = prof[i + 1];
      this.poly([[s0, h + y, a], [s1, h + y, a], [s1, h + z, c], [s0, h + z, c]], [0, a - c, z - y]);
    }
    if (ends) {
      const back = Math.min(0, prof[0][0], prof[prof.length - 1][0]);
      const ring = (s: number): P3[] => [[s, h + prof[0][1], back], ...prof.map(([o, y]): P3 => [s, h + y, o]), [s, h + prof[prof.length - 1][1], back]];
      this.poly(ring(s0), [-1, 0, 0]); this.poly(ring(s1), [1, 0, 0]);
    }
  }
  prism(pts: XZ[], o0: number, o1: number, back = false) {
    this.flat(pts, o1);
    if (back) this.poly(pts.map(([s, h]): P3 => [s, h, o0]), [0, 0, -1]);
    if (o1 - o0 < 1e-3) return;
    let cs = 0, ch = 0;
    for (const [s, h] of pts) { cs += s / pts.length; ch += h / pts.length; }
    pts.forEach(([s, h], i) => {
      const [t, j] = pts[(i + 1) % pts.length];
      this.poly([[s, h, o0], [t, j, o0], [t, j, o1], [s, h, o1]], [(s + t) / 2 - cs, (h + j) / 2 - ch, 0]);
    });
  }
  strut(a: XZ, c: XZ, w: number, o0: number, o1: number) {
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, u = (-(c[1] - a[1]) / l) * w / 2, v = ((c[0] - a[0]) / l) * w / 2;
    this.prism([[a[0] + u, a[1] + v], [c[0] + u, c[1] + v], [c[0] - u, c[1] - v], [a[0] - u, a[1] - v]], o0, o1);
  }
  disc(s: number, h: number, r: number, o0: number, o1: number, n = 12) {
    this.prism(Array.from({ length: n }, (_, i): XZ => [s + r * Math.cos((i / n) * 6.2832), h + r * Math.sin((i / n) * 6.2832)]), o0, o1);
  }
  ring(inner: XZ[], outer: XZ[], o0: number, o1: number, innerFace = true, outerFace = true) {
    for (let i = 0; i + 1 < inner.length; i++) {
      const [a, c, A, C] = [inner[i], inner[i + 1], outer[i], outer[i + 1]];
      this.flat([a, c, C, A], o1);
      const ds = (a[0] + c[0] - A[0] - C[0]) / 2, dh = (a[1] + c[1] - A[1] - C[1]) / 2;
      if (innerFace) this.poly([[a[0], a[1], o0], [c[0], c[1], o0], [c[0], c[1], o1], [a[0], a[1], o1]], [ds, dh, 0]);
      if (outerFace) this.poly([[A[0], A[1], o0], [C[0], C[1], o0], [C[0], C[1], o1], [A[0], A[1], o1]], [-ds, -dh, 0]);
    }
  }

  glass(s0: number, s1: number, h0: number, h1: number, o: number, cell: number, row = 0) {
    const h = h1 - h0;
    let gh = GLASS_H[0];
    for (const g of GLASS_H) if (Math.abs(g - h) < Math.abs(gh - h)) gh = g;
    const home = cell % 5 === 0;
    const win: Win = { mode: MODE.punched, floorH: GFH, w: GW, h: gh, sill: GSILL, recess: 0.2, cols: 2, rows: Math.round(gh / 0.32), trim: 0x2f2d2a, trimBits: 512 | 1024,
      frame: 0x2f2d2a, frameW: 0.06, seed: 417, lit: home ? 0.6 : 0.4, room: home ? ROOM.home : ROOM.hall, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: 0, base: this.p.base };
    const id = this.p.k.kit.id(`wesley|${gh}|${home}`, win);
    const b = this.b.paint(FRAME, id, GBAY), e = this.e;
    const u0 = (cell * 4 + 1) * GBAY + (GBAY - GW) / 2 + 0.002, u1 = u0 + GW - 0.004, v0 = row * GFH + GSILL + 0.002, v1 = v0 + gh - 0.004;
    const V = (s: number, y: number, u: number, v: number) => { const q = this.P(s, y, o); return b.v(q[0], q[1], q[2], e.nx, 0, e.nz, u, v); };
    b.q(V(s0, h0, u0, v0), V(s1, h0, u1, v0), V(s1, h1, u1, v1), V(s0, h1, u0, v1));
  }
}

export interface Light {
  c: number; w: number; h0: number; h1: number; n?: number;
    tr?: number[];
    arch?: boolean;
    hood?: boolean;
    sur?: number;
  d?: number; mull?: number;
}
export interface Hole { s0: number; s1: number; h0: number; h1: number }

export const holeOf = (l: Light): Hole => ({ s0: l.c - l.w / 2, s1: l.c + l.w / 2, h0: l.h0, h1: l.h1 });

export function skin(w: W, s0: number, s1: number, h0: number, h1: number, holes: Hole[], o = 0) {
  const hs = holes.filter((q) => q.s1 > s0 && q.s0 < s1 && q.h1 > h0 && q.h0 < h1);
  const xs = [...new Set([s0, s1, ...hs.flatMap((q) => [q.s0, q.s1]).filter((v) => v > s0 && v < s1)].map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b);
  let prev: { a: number; key: string; gaps: [number, number][] } | undefined;
  const flush = (end: number) => { if (prev) for (const [a, c] of prev.gaps) w.quad(prev.a, end, a, c, o); };
  for (let i = 0; i + 1 < xs.length; i++) {
    const m = (xs[i] + xs[i + 1]) / 2, col = hs.filter((q) => q.s0 < m && q.s1 > m).sort((a, b) => a.h0 - b.h0);
    const gaps: [number, number][] = [];
    let y = h0;
    for (const q of col) { if (q.h0 > y + 1e-3) gaps.push([y, q.h0]); y = Math.max(y, q.h1); }
    if (h1 > y + 1e-3) gaps.push([y, h1]);
    const key = gaps.join(';');
    if (prev?.key === key) continue;
    flush(xs[i]);
    prev = { a: xs[i], key, gaps };
  }
  flush(s1);
}

export const tudor = (u: number) => { const a = Math.min(1, Math.abs(u)); return a > 0.62 ? 0.55 * Math.sqrt(Math.max(0, 1 - ((a - 0.62) / 0.38) ** 2)) : 1 - 0.45 * (a / 0.62) ** 1.6; };
export const curve = (c: number, hw: number, h: number, rise: number, n: number, f: (u: number) => number = tudor): XZ[] =>
  Array.from({ length: n + 1 }, (_, i): XZ => { const u = -Math.cos((Math.PI * i) / n); return [c + u * hw, h + rise * f(u)]; });
export const round = (u: number) => Math.sqrt(Math.max(0, 1 - u * u));

export function spandrel(w: W, pts: XZ[], top: number, o0: number, o1: number) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, c] = [pts[i], pts[i + 1]];
    w.flat([a, c, [c[0], top], [a[0], top]], o1);
    w.poly([[a[0], a[1], o0], [c[0], c[1], o0], [c[0], c[1], o1], [a[0], a[1], o1]], [0, -1, 0]);
  }
}

export function light(w: W, l: Light, o = 0, seed = 0) {
  const { s0, s1, h0, h1 } = holeOf(l), n = l.n ?? 1, p = w.p, d = l.d ?? 0.2, g = o - d;
  const cell = ((seed * 7919) % 499) + 1, row = Math.round(h0 / 3.5);
  const pitch = l.w / n, t = l.mull ?? 0.13;
  if (p.lod > 0) {
    const f = o + 0.04;
    if (p.lod > 1) { w.glass(s0, s1, h0, h1, f, cell, row); return; }
    w.use(TRIM).quad(s0 - 0.1, s1 + 0.1, h0 - 0.1, h1 + 0.1, f - 0.02);
    for (let i = 0; i < n; i++) w.glass(s0 + i * pitch + (i ? t / 2 : 0), s0 + (i + 1) * pitch - (i < n - 1 ? t / 2 : 0), h0, h1, f, cell, row);
    w.use(TRIM);
    for (const y of l.tr ?? []) w.quad(s0, s1, y - 0.07, y + 0.07, f + 0.02);
    return;
  }
  w.use(REVEAL);
  w.side(s0, h0, h1, g, o, 1); w.side(s1, h0, h1, g, o, -1);
  w.shelf(s0, s1, h0, g, o, 1); w.shelf(s0, s1, h1, g, o, -1);
  const rows = [h0, ...(l.tr ?? []), h1];
  for (let i = 0; i < n; i++) {
    const a = s0 + i * pitch + (i ? t / 2 : 0), c = s0 + (i + 1) * pitch - (i < n - 1 ? t / 2 : 0);
    for (let r = 0; r + 1 < rows.length; r++) w.glass(a, c, rows[r], rows[r + 1], g, cell, row);
    if (l.arch) {
      const rise = Math.min(0.2, (c - a) * 0.36);
      w.use(TRIM);
      spandrel(w, curve((a + c) / 2, (c - a) / 2, h1 - rise, rise, p.close ? 8 : 4), h1, g, o - 0.05);
    }
  }
  w.use(TRIM);
  for (let i = 1; i < n; i++) {
    const m = s0 + i * pitch;
    if (p.close) {
      w.quad(m - t * 0.25, m + t * 0.25, h0, h1, o - 0.04);
      w.poly([[m - t / 2, h0, g], [m - t * 0.25, h0, o - 0.04], [m - t * 0.25, h1, o - 0.04], [m - t / 2, h1, g]], [-1, 0, 0.5]);
      w.poly([[m + t / 2, h0, g], [m + t * 0.25, h0, o - 0.04], [m + t * 0.25, h1, o - 0.04], [m + t / 2, h1, g]], [1, 0, 0.5]);
    } else w.box(m - t / 2, m + t / 2, h0, h1, g, o - 0.05, 3);
  }
  for (const y of l.tr ?? []) w.box(s0, s1, y - 0.07, y + 0.07, g, o - 0.06, 4);
  const sur = l.sur ?? 0.1;
  if (sur > 0) {
    w.run(s0 - sur - 0.04, s1 + sur + 0.04, h0, [[0, -0.13], [0.07, -0.13], [0.07, -0.04], [0, 0]].map(([a, y]): XZ => [a + o, y]));
    if (p.close || l.sur) {
      w.box(s0 - sur, s0, h0, h1, o, o + 0.025, 3);
      w.box(s1, s1 + sur, h0, h1, o, o + 0.025, 3);
      w.box(s0 - sur, s1 + sur, h1, h1 + sur, o, o + 0.025);
    }
  }
  if (l.hood) {
    const y = h1 + sur, a = s0 - sur - 0.1, c = s1 + sur + 0.1;
    w.run(a, c, y, [[o, 0], [o + 0.1, 0], [o + 0.1, 0.08], [o, 0.14]]);
    for (const [m, q] of [[a, a + 0.1], [c - 0.1, c]]) w.box(m, q, y - 0.3, y, o, o + 0.09, 2);
  }
}

export function wall(w: W, s0: number, s1: number, h0: number, h1: number, ls: Light[], extra: Hole[] = [], o = 0, surf: Surf = STONE) {
  w.use(surf);
  if (w.p.near) skin(w, s0, s1, h0, h1, [...ls.map(holeOf), ...extra], o);
  else w.quad(s0, s1, h0, h1, o);
  for (const l of ls) { const [x, z] = w.xz(l.c); light(w, l, o, Math.abs(Math.round(x * 3 + z * 7 + l.h0 * 11))); }
}

export const COURSE: XZ[] = [[0, 0], [0.08, 0], [0.1, 0.04], [0.1, 0.14], [0, 0.22]];
export const CORNICE: XZ[] = [[0, -0.42], [0.08, -0.42], [0.08, -0.32], [0.2, -0.2], [0.26, -0.16], [0.26, 0], [0, 0.02]];

export function gable(w: W, s0: number, s1: number, h: number, top: number, o: { from?: number; kneel?: boolean; thick?: number; lift?: number } = {}) {
  const c = (s0 + s1) / 2, from = o.from ?? h, th = o.thick ?? 0.32, lift = o.lift ?? 0.16;
  w.use(STONE);
  const pts: XZ[] = from < h - 1e-3 ? [[s0, from], [s1, from], [s1, h], [c, top], [s0, h]] : [[s0, h], [s1, h], [c, top]];
  w.flat(pts);
  if (w.p.lod > 1) return;
  w.poly(pts.map(([s, y]): P3 => [s, y, -th]), [0, 0, -1]);
  w.use(TRIM);
  const k = (top - h) / (c - s0), up = lift / Math.cos(Math.atan(k)) * 0.75;
  for (const [a, dir] of [[s0, -1], [s1, 1]]) {
    const A: XZ = [a, h], C: XZ = [c, top];
    const lo = (q: XZ, oo: number): P3 => [q[0], q[1] - 0.06, oo], hi = (q: XZ, oo: number): P3 => [q[0], q[1] + up, oo];
    const f = 0.05, r = -th - 0.05;
    w.poly([lo(A, f), lo(C, f), hi(C, f), hi(A, f)]);
    w.poly([hi(A, f), hi(C, f), hi(C, r), hi(A, r)], [dir * k, 1, 0]);
    w.poly([lo(A, r), lo(C, r), hi(C, r), hi(A, r)], [0, 0, -1]);
    if (w.p.near) w.poly([lo(A, 0), lo(C, 0), lo(C, f), lo(A, f)], [0, -1, 0]);
    if (o.kneel !== false && w.p.near) w.box(dir < 0 ? a - 0.06 : a - 0.42, dir < 0 ? a + 0.42 : a + 0.06, h - 0.3, h + up, -th - 0.05, 0.08);
    else if (w.p.near || o.kneel !== false) w.side(a, h - 0.06, h + up, r, f, dir);
  }
}

export function pipe(w: W, s: number, h1: number, h0 = w.g(s) - 0.2) {
  if (w.p.lod > 1) return;
  w.use(PIPE);
  if (!w.p.near) { w.quad(s - 0.06, s + 0.06, h0, h1, 0.08); return; }
  w.box(s - 0.055, s + 0.055, h0, h1 - 0.3, 0.06, 0.17, 3);
  w.box(s - 0.13, s + 0.13, h1 - 0.32, h1, 0.02, 0.26);
  if (w.p.close) for (let y = h0 + 1.2; y < h1 - 0.6; y += 1.8) w.box(s - 0.075, s + 0.075, y, y + 0.05, 0, 0.19);
}

export function lantern(w: W, s: number, h: number, o = 0, k = 1) {
  if (!w.p.near) return;
  const d = o + 0.32 * k, r = 0.11 * k;
  w.use(IRON);
  w.box(s - 0.05, s + 0.05, h + 0.3 * k, h + 0.55 * k, o, o + 0.04);
  w.box(s - 0.02, s + 0.02, h + 0.46 * k, h + 0.5 * k, o, d + 0.02);
  w.box(s - 0.015, s + 0.015, h + 0.36 * k, h + 0.47 * k, d - 0.015, d + 0.015, 3);
  const [x, z] = w.xz(s, d), y = w.p.base + h;
  w.b.cyl(x, y + 0.3 * k, z, r * 1.35, 0.02, 0.12 * k, 6);
  w.b.cyl(x, y - 0.1 * k, z, 0.02, r * 0.85, 0.1 * k, 6, false);
  w.use(GLOW);
  w.b.cyl(x, y, z, r * 0.8, r * 1.15, 0.3 * k, 6, false);
}

export function around(w: W, plan: XZ[]): Edge[] {
  const pts = plan.map(([s, o]) => w.xz(s, o));
  return pts.slice(1).map((q, i) => edgeAB(pts[i], q));
}

export function block(w: W, plan: XZ[], h0: number, h1: number, top = true, under = false, grow = 0) {
  const P = grow ? swell(plan, grow) : plan;
  for (const e of around(w, P)) w.p.on(e).quad(0, e.len, h0, h1);
  const ring = (h: number) => P.map(([s, o]): P3 => [s, h, o]);
  if (top) w.poly(ring(h1), [0, 1, 0]);
  if (under) w.poly(ring(h0), [0, -1, 0]);
}
export function swell(plan: XZ[], g: number): XZ[] {
  const n = plan.length;
  const N = (i: number): XZ => { const [a, c] = [plan[i], plan[i + 1]], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; };
  return plan.map(([s, o], i): XZ => {
    if (i === 0 || i === n - 1) { const ns = N(i ? n - 2 : 0)[0]; return [s + g / (Math.sign(ns) * Math.max(0.4, Math.abs(ns))), o]; }
    const a = N(i - 1), c = N(i), k = g / Math.max(0.35, 1 + a[0] * c[0] + a[1] * c[1]);
    return [s + (a[0] + c[0]) * k, o + (a[1] + c[1]) * k];
  });
}
export function loft(w: W, A: XZ[], ha: number, B: XZ[], hb: number) {
  for (let i = 0; i + 1 < A.length; i++) {
    const ds = A[i + 1][0] - A[i][0], dO = A[i + 1][1] - A[i][1];
    w.poly([[A[i][0], ha, A[i][1]], [A[i + 1][0], ha, A[i + 1][1]], [B[i + 1][0], hb, B[i + 1][1]], [B[i][0], hb, B[i][1]]], [-dO, 0, ds]);
  }
}
