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
    this.m.relief(this.e, s0, s1, this.y0 + y0, this.y0 + y1, d, this.lod > 0 && d < 0.15); return this;
  }
  c(s: number, w: number, y0: number, y1: number, d: number) { return this.r(s - w / 2, s + w / 2, y0, y1, d); }
  b(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.ebox(this.e, s0, s1, this.y0 + y0, this.y0 + y1, o0, o1); return this; }
  q(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, this.y0 + y0, this.y0 + y1, s0, this.y0 + y0, o); return this; }
  poly(pts: [number, number][], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  x(pts: [number, number][], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.lod > 0) return this;
    let cs = 0, cy = 0; for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length], ds = (A[0] + B[0]) / 2 - cs, dy = (A[1] + B[1]) / 2 - cy;
      this.m.faceTo([this.p(A[0], A[1], o0), this.p(B[0], B[1], o0), this.p(B[0], B[1], o1), this.p(A[0], A[1], o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
    return this;
  }
  disc(s: number, y: number, rx: number, ry: number, o0: number, o1: number, n = 12) {
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([s + Math.cos(t) * rx, y + Math.sin(t) * ry]); }
    return this.x(pts, o0, o1);
  }
  mould(s0: number, s1: number, prof: [number, number][], ext0 = 0, ext1 = 0) {
    const e = this.e;
    for (let i = 0; i < prof.length - 1; i++) {
      const [oa, ya] = prof[i], [ob, yb] = prof[i + 1], dout = yb - ya, dup = oa - ob;
      this.m.faceTo([this.p(s0 - ext0 * oa, ya, oa), this.p(s1 + ext1 * oa, ya, oa), this.p(s1 + ext1 * ob, yb, ob), this.p(s0 - ext0 * ob, yb, ob)], e.nx * dout, dup, e.nz * dout);
    }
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

function windows(k: MassSite, f: F): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const w of k.detail.walls) {
    if (w.e.nx * f.e.nx + w.e.nz * f.e.nz < 0.95) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      for (let i = 0; i < p.n; i++) for (let r = 0; r < p.rows; r++) {
        const [x, z] = pt2(w.e, p.a + (i + 0.5) * p.bw, 0);
        out.push([(x - f.e.a[0]) * f.e.tx + (z - f.e.a[1]) * f.e.tz, p.win.w, p.base + r * p.win.floorH + p.win.sill - f.y0, p.win.h]);
      }
    }
  }
  return out;
}

const S: [XZ, XZ] = [[-1225.4, -868.3], [-1187.6, -886.9]];
const A: [XZ, XZ] = [[-1203.6, -894.3], [-1207.8, -881.8]];
const Y0 = 3.9;

const ST: Surf = { s: SURF.plain, c: 0xdcdbd5 }, ST2: Surf = { s: SURF.plain, c: 0xc9c8c2 };
const FOOT = mat('concrete', '#b4b0a8'), BOARD: Surf = { s: SURF.plain, c: 0x2a2a2e }, SLAT = mat('wood', '#6a4a38');
const AMBER: Surf = { s: SURF.lamp, c: 0xffa030 }, REDL: Surf = { s: SURF.lamp, c: 0xff3020 }, LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };

function gy(k: MassSite, f: F, s: number, o: number) { const [x, z] = pt2(f.e, s, o); return k.groundY(x, z) - f.y0; }

function head(k: MassSite, f: F, s: number, o: number, o0: number, o1: number) {
  const y = Y0 - 0.14, g = gy(k, f, s, o);
  f.use(ST);
  f.side(s - 0.08, s + 0.08, [[o, y - 0.45], [o1, y - 0.1], [o1, y], [o, y]]);
  f.side(s - 0.08, s + 0.08, [[o, y - 0.45], [o, y], [o0, y], [o0, y - 0.1]]);
  f.use(FOOT).b(s - 0.3, s + 0.3, g - 0.5, g + 0.25, o - 0.3, o + 0.3);
}
function bench(k: MassSite, f: F, s: number, o: number) {
  const g = gy(k, f, s, o);
  f.use(SLAT).b(s - 0.9, s + 0.9, g + 0.42, g + 0.48, o - 0.22, o + 0.22).b(s - 0.9, s + 0.9, g + 0.6, g + 0.9, o - 0.26, o - 0.21);
  f.use(BOARD);
  for (const d of [-0.8, 0.8]) f.b(s + d - 0.03, s + d + 0.03, g - 0.2, g + 0.85, o - 0.27, o - 0.22).b(s + d - 0.03, s + d + 0.03, g - 0.2, g + 0.42, o + 0.15, o + 0.2);
}
function board(f: F, s: number, o: number) {
  const y = 2.75;
  f.use(BOARD).b(s - 0.06, s + 0.06, y, y + 0.42, o - 0.7, o + 0.7).b(s - 0.05, s + 0.05, y + 0.42, y + 0.68, o - 0.35, o + 0.35);
  for (const d of [-0.5, 0.5]) f.b(s - 0.02, s + 0.02, y + 0.42, Y0, o + d - 0.02, o + d + 0.02);
  for (const d of [-1, 1]) {
    const x = s + d * 0.065;
    f.use(AMBER).b(x - 0.005, x + 0.005, y + 0.1, y + 0.17, o - 0.55, o + 0.55);
    f.use(REDL).b(s + d * 0.055 - 0.005, s + d * 0.055 + 0.005, y + 0.5, y + 0.6, o + 0.05, o + 0.28);
    f.use({ s: SURF.plain, c: 0x2f6fc0 }).b(s + d * 0.065 - 0.005, s + d * 0.065 + 0.005, y + 0.26, y + 0.36, o - 0.12, o + 0.12);
  }
}

function draw(k: MassSite) {
  if (k.lod === 2) return;
  const f = new F(k, ...S), a = new F(k, ...A);
  k.m.paint(ST2).cap(k.mass.poly, f.y0 + Y0 - 0.01, true);
  f.use(ST);
  for (const o of [-0.4, -1.3, -2.2, -3.1, -3.95]) f.b(0.1, f.L - 0.3, Y0 - 0.15, Y0, o - 0.05, o + 0.05);
  a.use(ST);
  for (const o of [-0.5, -1.7, -3.0, -4.3, -5.5]) a.b(0.6, 10.5, Y0 - 0.15, Y0, o - 0.05, o + 0.05);
  for (const c of k.model.columns ?? []) for (const t of c.at) {
    const [x, z] = pt2(c.wall.e, t, c.out), loc = (g: F): [number, number] => [(x - g.e.a[0]) * g.e.tx + (z - g.e.a[1]) * g.e.tz, (x - g.e.a[0]) * g.e.nx + (z - g.e.a[1]) * g.e.nz];
    const [s, o] = loc(f);
    if (o > -4.3) head(k, f, s, o, -4.15, -0.2); else { const [u, v] = loc(a); head(k, a, u, v, -5.6, -0.3); }
  }
  if (k.lod > 0) return;
  for (let i = 0; i < 7; i++) {
    const s = 4.3 + i * 5.4;
    f.use(LAMP).b(s - 0.6, s + 0.6, Y0 - 0.2, Y0 - 0.15, -1.36, -1.24);
    if (i % 2 === 0) bench(k, f, s, -2.6);
    if (i === 1 || i === 4) board(f, s + 1.2, -1.5);
  }
}
export default {
  id: 'osm:way/1080606061',
  arrange(_c, m) { for (const d of m.detail!) { d.style.arch = 'utility'; d.style.parapet = 0; d.style.wall = ST; } },
  draw,
} satisfies Site;
