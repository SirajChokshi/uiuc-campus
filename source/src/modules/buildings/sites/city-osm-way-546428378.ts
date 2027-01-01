import { SURF, at, edgeAB, material, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const mat = (m: string, c: string): Surf => material(m, c, { s: SURF.plain, c: 0x808080 });
const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

class F {
  e: Edge; L: number; m: MeshBuf; y0: number; lod: number;
  constructor(k: MassSite, a: XZ, b: XZ) { this.e = edgeAB(a, b); this.L = this.e.len; this.m = k.m; this.y0 = k.model.base; this.lod = k.lod; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.y0 + y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  r(s0: number, s1: number, y0: number, y1: number, d: number) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return this;
    if (d >= 0.35 || (this.lod === 0 && d >= 0.25)) { this.m.relief(this.e, s0, s1, this.y0 + y0, this.y0 + y1, d, this.lod > 0); return this; }
    this.q(s0, s1, y0, y1, d);
    if (this.lod > 0 || d < 0.06) return this;
    const w = s1 - s0, h = y1 - y0, e = this.e;
    if (w >= h * 0.7) {
      if (y1 < 10) this.m.faceTo([this.p(s0, y1, 0), this.p(s1, y1, 0), this.p(s1, y1, d), this.p(s0, y1, d)], 0, 1, 0);
      if (y0 > 1.2) this.m.faceTo([this.p(s0, y0, 0), this.p(s1, y0, 0), this.p(s1, y0, d), this.p(s0, y0, d)], 0, -1, 0);
    }
    if (h >= w * 0.7 || (d >= 0.12 && w < 6)) for (const [s, g] of [[s0, -1], [s1, 1]]) this.m.faceTo([this.p(s, y0, 0), this.p(s, y0, d), this.p(s, y1, d), this.p(s, y1, 0)], e.tx * g, 0, e.tz * g);
    return this;
  }
  c(s: number, w: number, y0: number, y1: number, d: number) { return this.r(s - w / 2, s + w / 2, y0, y1, d); }
  b(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.ebox(this.e, s0, s1, this.y0 + y0, this.y0 + y1, o0, o1); return this; }
  q(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, this.y0 + y0, this.y0 + y1, s0, this.y0 + y0, o); return this; }
  poly(pts: [number, number][], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  x(pts: [number, number][], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.lod > 0 || o1 - o0 < 0.07) return this;
    let cs = 0, cy = 0; for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length], ds = (A[0] + B[0]) / 2 - cs, dy = (A[1] + B[1]) / 2 - cy;
      this.m.faceTo([this.p(A[0], A[1], o0), this.p(B[0], B[1], o0), this.p(B[0], B[1], o1), this.p(A[0], A[1], o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
    return this;
  }
  disc(s: number, y: number, rx: number, ry: number, o0: number, o1: number, n = 12) {
    n = Math.min(n, this.lod ? 6 : 8);
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([s + Math.cos(t) * rx, y + Math.sin(t) * ry]); }
    return this.x(pts, o0, o1);
  }
  mould(s0: number, s1: number, prof: [number, number][], ext0 = 0, ext1 = 0) {
    const e = this.e;
    if (this.lod === 1 && prof.length > 4) {
      let far = 0; for (const [o] of prof) far = Math.max(far, o);
      const A = prof[0], Z = prof[prof.length - 1], lo = prof.find((p) => p[0] === far)!, hi = [...prof].reverse().find((p) => p[0] === far)!;
      prof = lo === hi ? [A, lo, Z] : [A, lo, hi, Z];
    }
    for (let i = 0; i < prof.length - 1; i++) {
      const [oa, ya] = prof[i], [ob, yb] = prof[i + 1], dout = yb - ya, dup = oa - ob;
      this.m.faceTo([this.p(s0 - ext0 * oa, ya, oa), this.p(s1 + ext1 * oa, ya, oa), this.p(s1 + ext1 * ob, yb, ob), this.p(s0 - ext0 * ob, yb, ob)], e.nx * dout, dup, e.nz * dout);
    }
    if (this.lod > 0 && prof.every((p) => p[0] < 0.5)) return this;
    if (!ext0) this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    if (!ext1) this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    return this;
  }
  side(s0: number, s1: number, prof: [number, number][]) {
    const e = this.e; let co = 0, cy = 0;
    for (const [o, y] of prof) { co += o / prof.length; cy += y / prof.length; }
    this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    for (let i = 0; i < prof.length; i++) {
      const A = prof[i], B = prof[(i + 1) % prof.length];
      if (A[0] <= 0.001 && B[0] <= 0.001) continue;
      const dout = (A[0] + B[0]) / 2 - co;
      this.m.faceTo([this.p(s0, A[1], A[0]), this.p(s1, A[1], A[0]), this.p(s1, B[1], B[0]), this.p(s0, B[1], B[0])], e.nx * dout, (A[1] + B[1]) / 2 - cy, e.nz * dout);
    }
    return this;
  }
  frame(s0: number, s1: number, y0: number, y1: number, t: number, d: number, sill = true) {
    this.r(s0 - t, s0, y0, y1, d).r(s1, s1 + t, y0, y1, d).r(s0 - t, s1 + t, y1, y1 + t, d);
    if (sill) this.r(s0 - t, s1 + t, y0 - t, y0, d);
    return this;
  }
  arch(curve: [number, number][], t: number, o0: number, o1: number, top?: number) {
    const e = this.e;
    for (let i = 0; i < curve.length - 1; i++) {
      const [a, ya] = curve[i], [b, yb] = curve[i + 1], ta = top ?? ya + t, tb = top ?? yb + t;
      this.poly([[a, ya], [b, yb], [b, tb], [a, ta]], o1);
      if (this.lod > 0) continue;
      this.m.faceTo([this.p(a, ya, o0), this.p(b, yb, o0), this.p(b, yb, o1), this.p(a, ya, o1)], e.tx * (ya - yb), -(b - a), e.tz * (ya - yb));
      if (top === undefined) this.m.faceTo([this.p(a, ta, o0), this.p(b, tb, o0), this.p(b, tb, o1), this.p(a, ta, o1)], e.tx * (yb - ya), b - a, e.tz * (yb - ya));
    }
    return this;
  }
  beam(a: [number, number, number], b: [number, number, number], w: number) { this.m.beam(this.p(...a), this.p(...b), w); return this; }
  post(s: number, o: number, y0: number, y1: number, r: number, n = 8) { const [x, z] = pt2(this.e, s, o); this.m.cyl(x, this.y0 + y0, z, r, r, y1 - y0, n, false); return this; }
}

const N: [XZ, XZ] = [[-1214.7, -1112.3], [-1241.2, -1120.3]];
const EN: [XZ, XZ] = [[-1219.3, -1097.3], [-1214.7, -1112.3]];
const ES: [XZ, XZ] = [[-1225, -1078.6], [-1220.6, -1093]];
const LK: [XZ, XZ] = [[-1220.6, -1093], [-1219.3, -1097.3]];
const C1: [XZ, XZ] = [[-1220.6, -1093], [-1231.4, -1096.2]];
const C3: [XZ, XZ] = [[-1230.1, -1100.6], [-1219.3, -1097.3]];
const BR = "#a8684f";
const TCC = "#8a5242";
const CS = [3.54, 8.69, 13.84, 18.99, 24.14];
const CE = [2.9, 7.85, 12.8];
const CW = [[3.2, 1], [7.5, 2], [11.8, 1]];
const BAY = 5.15;
const D = 14.03;
const Y2 = 5.35;
const H2 = 2.6;
const Y3 = 9.0;
const PITCH = 3.05;
const STEP = 2.05;

const BRICK = mat('brick_red', BR), TC = mat('terracotta', TCC), TCD = tone(TC, 0.78), TCL = tone(TC, 1.12);
const CU: Surf = { s: SURF.copper, c: 0x6f9e92 }, CUD = tone(CU, 0.8), CUL = tone(CU, 1.12);
const STONE = mat('limestone', '#b5ab98'), BRONZE: Surf = { s: SURF.metal, c: 0x2e2a24 }, GOLD: Surf = { s: SURF.metal, c: 0xb8964c };
const AC: Surf = { s: SURF.plain, c: 0xc9c6bc };

function cornice(f: F, crests: number[], e0: number, e1: number) {
  if (f.lod === 2) { f.use(CU).mould(-e0, f.L + e1, [[0, 19.0], [1.0, 19.1], [1.0, 19.8], [0, 19.85]], 0.001, 0.001); for (const [x, g, o] of [[-e0, -1, e0], [f.L + e1, 1, e1]]) if (o === 1) f.m.faceTo([f.p(x, 19.05, 0), f.p(x, 19.1, 1), f.p(x, 19.8, 1), f.p(x, 19.85, 0)], f.e.tx * g, 0, f.e.tz * g); return; }
  f.use(TCD).mould(0, f.L, [[0, 18.75], [0.12, 18.8], [0.2, 18.95], [0.2, 19.05]], e0, e1);
  f.use(CUD).mould(0, f.L, [[0.2, 19.05], [0.95, 19.15]], e0, e1);
  f.use(CU).mould(0, f.L, [[0.95, 19.15], [1.02, 19.22], [1.02, 19.55], [1.12, 19.65], [1.12, 19.78], [-0.3, 19.85]], e0, e1);
  if (f.lod === 0) {
    f.use(TCD);
    for (let s = 0.2; s < f.L - 0.1; s += 0.4) { f.q(s - 0.09, s + 0.09, 18.82, 19.04, 0.3); f.m.faceTo([f.p(s - 0.09, 18.82, 0.12), f.p(s + 0.09, 18.82, 0.12), f.p(s + 0.09, 18.82, 0.3), f.p(s - 0.09, 18.82, 0.3)], 0, -1, 0); }
    f.use(CUD);
    for (let s = 0.25; s < f.L; s += 0.5) f.q(s - 0.06, s + 0.06, 19.26, 19.52, 1.035);
  }
  f.use(CUL);
  for (const c of crests) {
    const pts: [number, number][] = [];
    const n = f.lod ? 3 : 5;
    for (let i = 0; i <= n; i++) { const t = Math.PI - (i / n) * Math.PI; pts.push([c + Math.cos(t) * 0.42, 19.72 + Math.sin(t) * 0.32]); }
    f.poly(pts, 1.1);
  }
}

function belt(f: F, e0: number, e1: number) {
  if (f.lod === 2) return;
  f.use(TC).mould(0, f.L, [[0, 4.72], [0.1, 4.76], [0.12, 4.9], [0.26, 5.0], [0.26, 5.14], [0, 5.2]], e0, e1);
  f.use(TCL).r(0, f.L, 4.45, 4.72, 0.05);
}

function display(f: F, c: number, w: number) {
  const a = c - w / 2, z = c + w / 2, y = Y2 + H2;
  if (f.lod) { f.use(TC).q(a - 0.2, z + 0.2, Y2 - 0.12, Y2, 0.12); f.use(TCD).q(a - 0.35, z + 0.35, y + 0.16, y + 0.44, 0.2); return; }
  f.use(TC).frame(a, z, Y2, y, 0.16, 0.07, false);
  f.r(a - 0.2, z + 0.2, Y2 - 0.12, Y2, 0.12);
  f.use(TCD).mould(a - 0.35, z + 0.35, [[0, y + 0.16], [0.12, y + 0.2], [0.24, y + 0.32], [0.24, y + 0.4], [0, y + 0.46]]);
  if (f.lod === 0) {
    f.use({ s: SURF.metal, c: 0x2b3f38 });
    for (const t of [1 / 3, 2 / 3]) f.q(a + w * t - 0.05, a + w * t + 0.05, y - 0.62, y, -0.1);
  }
}

function frieze(f: F, edges: number[]) {
  f.use(TC).r(0, f.L, 17.6, 17.78, 0.1);
  f.use(TCL).q(0.3, f.L - 0.3, 17.9, 18.65, 0.02);
  for (const e of edges) {
    if (f.lod) { f.use(TCD).q(e - 0.26, e + 0.26, 18.01, 18.53, 0.06).q(e - 0.16, e + 0.16, 16.5, 17.6, 0.06); continue; }
    f.use(TCD).disc(e, 18.27, 0.3, 0.3, 0, 0.1, 8);
    if (f.lod === 0) f.use(TCL).disc(e, 18.27, 0.17, 0.17, 0.1, 0.14, 10);
    f.use(TCD).c(e, 0.5, 17.35, 17.6, 0.08).c(e, 0.26, 16.5, 17.35, 0.06);
    if (f.lod === 0) f.x([[e - 0.16, 16.5], [e + 0.16, 16.5], [e, 16.2]], 0, 0.06);
  }
}

function pier(f: F, a: number, z: number) {
  f.use(STONE).r(a - 0.03, z + 0.03, -0.5, 0.6, 0.14);
  if (f.lod) return;
  f.use(BRICK).r(a, z, 0.6, 4.45, 0.1);
  f.use(TC).r(a, z, 4.45, 4.75, 0.14);
  if (f.lod === 0) {
    f.use(tone(BRICK, 0.8));
    for (let y = 1.1; y < 4.3; y += 0.55) f.q(a, z, y, y + 0.06, 0.11);
    f.use(TCD).c((a + z) / 2, 0.3, 4.5, 4.7, 0.18);
  }
}

function acs(f: F, cs: number[][], seed: number) {
  if (f.lod) return;
  let i = seed;
  for (const [c, n, rows, y0, st] of cs) for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) {
    i = (i * 1103515245 + 12345) & 0x7fffffff;
    if (i % 5) continue;
    const s = c + (j - (n - 1) / 2) * st + 0.25, y = y0 + r * PITCH + 0.03;
    f.use(AC).r(s - 0.3, s + 0.3, y, y + 0.38, 0.28);
    f.use(tone(AC, 0.6)).q(s - 0.24, s + 0.24, y + 0.07, y + 0.3, 0.29);
  }
}

function lobby(k: MassSite, f: F) {
  const a = D - 2.3, z = D + 2.3;
  if (f.lod) { f.use(BRONZE).q(a, z, 3.0, 3.58, 0.12); } else f.use(BRONZE).b(a, z, 3.0, 3.58, -0.3, 0.12);
  if (f.lod === 2) return;
  f.use(GOLD).r(a, z, 3.0, 3.05, 0.14).r(a, z, 3.53, 3.58, 0.14);
  if (f.lod < 2) k.signs.push({ text: 'LINCOLN BUILDING', p: f.p(D, 3.29, 0.135), nx: f.e.nx, nz: f.e.nz, w: 4.4, h: 0.46, fg: 0xc9a75a, bg: 0x2e2a24, serif: true, lit: true });
  if (f.lod === 0) {
    f.use(BRONZE).m.faceTo([f.p(a, 2.94, -1.1), f.p(z, 2.94, -1.1), f.p(z, 2.94, 0), f.p(a, 2.94, 0)], 0, -1, 0);
    f.use({ s: SURF.lamp, c: 0xffd9a0 });
    for (const o of [-1.2, 1.2]) f.m.faceTo([f.p(D + o - 0.15, 2.9, -0.7), f.p(D + o + 0.15, 2.9, -0.7), f.p(D + o + 0.15, 2.9, -0.4), f.p(D + o - 0.15, 2.9, -0.4)], 0, -1, 0);
  }
}

function draw(k: MassSite) {
  if (k.mass.part === 1 && k.lod < 2) {
    const f = new F(k, ...LK);
    f.use(tone(BRICK, 0.85)).r(0, f.L, 4.7, 4.95, 0.08);
    f.use(STONE).r(0, f.L, 12.2, 12.35, 0.08);
    return;
  }
  if (k.mass.part !== 0) return;
  const n = new F(k, ...N), en = new F(k, ...EN), es = new F(k, ...ES);
  const edges = [0, 1, 2, 3, 4, 5].map((i) => CS[0] - BAY / 2 + i * BAY);
  cornice(n, edges, 1, 0.4);
  cornice(en, [1.2, 7.85, 14.5], 0.6, 1);
  cornice(es, [1.2, 7.5, 13.8], 0.4, 0.6);
  lobby(k, n);
  if (k.lod === 2) return;
  belt(n, 1, 0); belt(en, 0, 1);
  frieze(n, edges); frieze(en, [0.5, 5.37, 10.33, 15.2]);
  for (const c of CS) display(n, c, 3.7);
  for (const c of CE) display(en, c, 3.5);
  pier(n, 9.75, D - 2.3); pier(n, D + 2.3, D + 3.3); pier(n, 26.65, n.L);
  for (const [a, z] of [[0, 1.1], [4.7, 6.05], [9.65, 11.0], [14.6, en.L]]) pier(en, a, z);
  es.use(tone(BRICK, 0.85)).r(0, es.L, 4.7, 4.95, 0.08);
  es.use(TCD).r(0, es.L, 18.2, 18.4, 0.06);
  es.use({ s: SURF.metal, c: 0x4a3a32 }).r(4.5, 5.5, 0, 2.2, 0.04);
  es.use(TCD).frame(4.5, 5.5, 0, 2.2, 0.15, 0.1, false);
  for (const w of [C1, C3]) { const f = new F(k, ...w); f.use(CU).r(0, f.L, 19.3, 19.75, 0.4); }
  acs(n, CS.map((c) => [c, 2, 3, Y3, 1.88]), 7);
  acs(en, CE.map((c, i) => [c, i === 1 ? 2 : 1, 3, Y3, STEP]), 11);
  acs(es, CW.map(([c, m]) => [c, m, 4, Y3 - PITCH, 1.9]), 3);
}
export default { id: 'osm:way/546428378', keepCorrections: true, draw } satisfies Site;
