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

const S: [XZ, XZ] = [[-1257.2, -879.9], [-1244.8, -876.1]];
const D = 1.46;
const N = 5;
const STEP = 2.47;
const Y0 = 2.85;
const Y1 = 3.2;

const ST: Surf = { s: SURF.metal, c: 0x4a4e52 }, LT: Surf = { s: SURF.plain, c: 0x9a9ea2 }, SEAT: Surf = { s: SURF.metal, c: 0x8c9094 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };

function draw(k: MassSite) {
  if (k.lod === 2) return;
  const f = new F(k, ...S), o = -D + 0.25, s0 = f.L / 2 - (N * STEP) / 2;
  k.m.paint(LT).cap(k.mass.poly, f.y0 + Y0 - 0.01, true);
  for (let i = 0; i <= N; i++) {
    const s = s0 + i * STEP;
    f.use(ST).b(s - 0.05, s + 0.05, Y0 - 0.14, Y0, o - 0.1, -0.1).b(s - 0.05, s + 0.05, Y1, Y1 + 0.05, -D + 0.05, -0.05);
    if (k.lod === 0) f.beam([s, Y0 - 0.7, o], [s, Y0 - 0.1, o + 0.7], 0.06);
  }
  for (let i = 0; i < N; i++) {
    const a = s0 + i * STEP, z = a + STEP, c = (a + z) / 2, [x, w] = pt2(f.e, c, o), g = k.groundY(x, w) - f.y0;
    f.use(ST).b(a, z, g + 1.0, g + 1.06, o - 0.03, o + 0.03).b(a, z, g + 2.3, g + 2.36, o - 0.03, o + 0.03);
    if (i % 2 === 0) {
      f.use(SEAT).b(c - 0.9, c + 0.9, g + 0.42, g + 0.48, o + 0.1, o + 0.55);
      f.use(ST);
      for (const d of [-0.7, 0.7]) f.b(c + d - 0.03, c + d + 0.03, g - 0.2, g + 0.42, o + 0.28, o + 0.36);
    }
    f.use(LAMP).b(c - 0.5, c + 0.5, Y0 - 0.06, Y0 - 0.01, -D / 2 - 0.06, -D / 2 + 0.06);
  }
}
export default {
  id: 'osm:way/1081537644',
  arrange(_c, m) { for (const d of m.detail!) { d.style.arch = 'utility'; d.style.parapet = 0; d.style.wall = ST; } },
  draw,
} satisfies Site;
