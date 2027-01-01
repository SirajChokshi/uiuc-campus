
import { Face, lathe } from '../realism/brickwork-kit.ts';
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as Windows from '../realism/mf-craft-windows.ts';
import { SURF, at, edgeAB, mixc, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';

export type Q = [number, number];
const OX = -1417.6, OZ = -249;
export const LEN = Math.hypot(84.2, 0.4);
export const UX = -84.2 / LEN, UZ = -0.4 / LEN;
export const xz = (u: number, v: number): XZ => [OX + u * UX + v * UZ, OZ + u * UZ - v * UX];
export const edge = (u0: number, v0: number, u1: number, v1: number) => edgeAB(xz(u0, v0), xz(u1, v1));
export const north = (u0: number, u1: number, v: number) => edge(u0, v, u1, v);
export const south = (u0: number, u1: number, v: number) => edge(u1, v, u0, v);
export const west = (u: number, v0: number, v1: number) => edge(u, v0, u, v1);
export const east = (u: number, v0: number, v1: number) => edge(u, v1, u, v0);

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const GLOW = paint(0xffe2b8, SURF.lamp), COOL = paint(0xe6eeff, SURF.lamp);
export const IRON = paint(0x2b2a29), BRONZE = paint(0x4a3f37), ALU = paint(0xcfd1cd), GALV = paint(0x8f918f);
export const CONC = paint(0x9c988f, SURF.concrete);
export const rnd = (i: number, j = 0) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };

export const SATIN = FINISH.paint;
export const drift = (x: number, seed = 0) => { const i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t); return rnd(i, seed) * (1 - u) + rnd(i + 1, seed) * u; };

export class Pen {
  readonly k: MassSite; readonly m: MeshBuf; readonly Y: number; readonly lod: number;
  readonly near: boolean; readonly close: boolean;
  constructor(k: MassSite) {
    this.k = k; this.m = k.m; this.Y = k.model.base; this.lod = k.lod;
    this.near = k.lod === 0; this.close = k.lod === 0 && k.close;
  }
  p(u: number, y: number, v: number): P3 { const [x, z] = xz(u, v); return [x, this.Y + y, z]; }
  g(u: number, v: number) { const [x, z] = xz(u, v); return this.k.groundY(x, z) - this.Y; }
  box(f: Surf, u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, open = 1) {
    const [x, z] = xz((u0 + u1) / 2, (v0 + v1) / 2);
    this.m.paint(f, 0, this.k.gr).box(x, this.Y + y0, z, Math.abs(u1 - u0), y1 - y0, Math.abs(v1 - v0), UX, UZ, open);
  }
  lid(f: Surf, u0: number, v0: number, u1: number, v1: number, y: number, up = 1) {
    this.m.paint(f).faceTo([this.p(u0, y, v0), this.p(u1, y, v0), this.p(u1, y, v1), this.p(u0, y, v1)], 0, up, 0);
  }
  cyl(f: Surf, u: number, v: number, y0: number, y1: number, r: number, n = 8, r1 = r) {
    const [x, z] = xz(u, v);
    this.m.paint(f).cyl(x, this.Y + y0, z, r, r1, y1 - y0, this.near ? n : Math.min(n, 5));
  }
  turn(f: Surf, u: number, v: number, y: number, prof: Q[], n = 10) {
    const [x, z] = xz(u, v);
    lathe(this.m.paint(f), x, z, prof.map(([r, h]): Q => [r, this.Y + y + h]), this.close ? n : Math.min(n, 6), f.c);
  }
  on(e: Edge) { return new Wall(this, e); }
}

export class Wall {
  readonly pen: Pen; readonly e: Edge; readonly m: MeshBuf; readonly Y: number;
  readonly near: boolean; readonly close: boolean;
  constructor(pen: Pen, e: Edge) { this.pen = pen; this.e = e; this.m = pen.m; this.Y = pen.Y; this.near = pen.near; this.close = pen.close; }
  off(o: number) { return new Wall(this.pen, edgeAB(pt2(this.e, 0, o), pt2(this.e, this.e.len, o))); }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.Y + y, o); }
  g(s: number, o = 0.5) { const [x, z] = pt2(this.e, s, o); return this.pen.k.groundY(x, z) - this.Y; }
  face(f: Surf, a: number, b: number, lo: number, hi: number, o: number) {
    if (b - a > 1e-3 && hi - lo > 1e-3) this.m.paint(f, 0, this.pen.k.gr).wall(this.e, a, b, this.Y + lo, this.Y + hi, a, lo, o || 1e-4);
  }
  rise(f: Surf, a: number, b: number, lo: number, h0: number, h1: number, o: number) {
    this.m.paint(f, 0, this.pen.k.gr).wall(this.e, a, b, this.Y + lo, this.Y + h0, a, lo, o || 1e-4, this.Y + h1);
  }
  grad(f: Surf, a: number, b: number, lo: number, hi: number, o: number, k0: number, k1: number) {
    const m = this.m.paint(f, 0, this.pen.k.gr), e = this.e;
    const V = (s: number, y: number, k: number) => { m.col = shade(f.c, k); return m.v(...this.p(s, y, o), e.nx, 0, e.nz, s, y); };
    m.q(V(a, lo, k0), V(b, lo, k0), V(b, hi, k1), V(a, hi, k1));
  }
  sheet(f: Surf, xs: number[], ys: number[], o: number, k: (x: number, y: number, i: number, j: number) => number, top?: (x: number) => number) {
    const m = this.m.paint(f, 0, this.pen.k.gr), e = this.e, i0 = m.nv, n = xs.length;
    ys.forEach((y0, j) => xs.forEach((x, i) => {
      const y = top && j === ys.length - 1 ? top(x) : y0;
      m.col = shade(f.c, k(x, y, i, j));
      m.v(...this.p(x, y, o), e.nx, 0, e.nz, x, y);
    }));
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < n; i++) { const a = i0 + j * n + i; m.q(a, a + 1, a + n + 1, a + n); }
  }
  skin(f: Surf, xs: number[], rows: Q[]) {
    const m = this.m.paint(f, 0, this.pen.k.gr), e = this.e, i0 = m.nv, n = xs.length;
    for (const [y, o] of rows) for (const x of xs) m.v(...this.p(x, y, o), e.nx, 0, e.nz, x, y);
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) { const a = i0 + j * n + i; m.q(a + n, a + n + 1, a + 1, a); }
  }
  ribbon(f: Surf, pts: [number, number, number, number][], lo: number, hi: number, flip = 1) {
    const m = this.m.paint(f), e = this.e, i0 = m.nv;
    let u = 0;
    pts.forEach(([s, o, ds, dO], i) => {
      if (i) u += Math.hypot(s - pts[i - 1][0], o - pts[i - 1][1]);
      const nx = (e.tx * ds + e.nx * dO) * flip, nz = (e.tz * ds + e.nz * dO) * flip;
      m.v(...this.p(s, lo, o), nx, 0, nz, u, lo); m.v(...this.p(s, hi, o), nx, 0, nz, u, hi);
    });
    for (let i = 0; i + 1 < pts.length; i++) { const a = i0 + i * 2; if (flip > 0) m.q(a, a + 2, a + 3, a + 1); else m.q(a + 2, a, a + 1, a + 3); }
  }
  coat(c: number, a: number, b: number, lo: number, hi: number, o: number) {
    const m = this.m.paint(paint(c), SATIN), e = this.e, i0 = m.nv;
    for (const [x, y, k] of [[a, lo, 0.94], [b, lo, 0.94], [b, hi, 1.05], [a, hi, 1.05]]) {
      m.col = shade(c, k);
      m.v(...this.p(x, y, o), e.nx, 0, e.nz, (x - a) * 0.01, (y - lo) * 0.01);
    }
    m.q(i0, i0 + 1, i0 + 2, i0 + 3);
  }
  sheen(c: number, a: number, b: number, lo: number, hi: number, o: number, seed = 0) {
    const m = this.m.paint(paint(c), SATIN), e = this.e, i0 = m.nv, W = b - a, H = hi - lo;
    const low = mixc(c, 0x5d7480, 0.3), high = mixc(c, 0xf2f8fa, 0.35), gleam = mixc(c, 0xffffff, 0.6);
    const at0 = 0.25 + 0.4 * rnd(seed, 3), lean = 0.35 * Math.min(1, W / 1.2), tone = 0.97 + 0.05 * rnd(seed, 5);
    const cols = this.close ? [-1, -0.16, 0, 0.16, 2] : [-1, 2], rows = this.close ? [0, 0.45, 1] : [0, 1], n = cols.length;
    for (const t of rows) for (const q of cols) {
      const mid = at0 + lean * (t - 0.5), x = q < -0.5 ? 0 : q > 1 ? 1 : Math.min(0.98, Math.max(0.02, mid + q));
      const base = mixc(low, high, t);
      m.col = shade(q === 0 ? mixc(base, gleam, 0.2 + 0.12 * rnd(seed, 8)) : base, tone);
      m.v(...this.p(a + W * x, lo + H * t, o), e.nx, 0, e.nz, x * 0.01, t * 0.01);
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) { const v = i0 + j * n + i; m.q(v, v + 1, v + n + 1, v + n); }
  }
  quad(f: Surf, pts: P3[], d: P3) {
    const e = this.e;
    this.m.paint(f, 0, this.pen.k.gr).faceTo(pts.map((q) => this.p(...q)), e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]);
  }
  cheek(f: Surf, s: number, lo: number, hi: number, o0: number, o1: number, dir: number) {
    this.quad(f, [[s, lo, o0], [s, lo, o1], [s, hi, o1], [s, hi, o0]], [dir, 0, 0]);
  }
  slab(f: Surf, a: number, b: number, y: number, o0: number, o1: number, dir = 1) {
    this.quad(f, [[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], [0, dir, 0]);
  }
  blk(f: Surf, a: number, b: number, lo: number, hi: number, o1: number, keep = false, o0 = 0) {
    if (b - a < 1e-3 || hi - lo < 1e-3) return;
    this.face(f, a, b, lo, hi, o1);
    if ((!this.near && !keep && o1 - o0 < 0.12) || (!this.close && !keep && o1 - o0 < 0.05)) return;
    this.cheek(f, a, lo, hi, o0, o1, -1); this.cheek(f, b, lo, hi, o0, o1, 1);
    this.slab(f, a, b, hi, o0, o1, 1); this.slab(f, a, b, lo, o0, o1, -1);
  }
  box(f: Surf, a: number, b: number, lo: number, hi: number, o0: number, o1: number) {
    this.m.paint(f).ebox(this.e, a, b, this.Y + lo, this.Y + hi, o0, o1, 0);
  }
  beam(f: Surf, A: P3, B: P3, w: number) { this.m.paint(f).beam(this.p(...A), this.p(...B), w); }
  boss(f: Surf, s: number, y: number, prof: Q[], n = 10) { this.kit(f).boss(s, this.Y + y, prof, this.close ? n : 6); }
  hood(f: Surf, a: number, b: number, side: Q[]) { this.kit(f).bracket(a, b, side.map(([o, y]): Q => [o, this.Y + y])); }
  wash(s: number, y: number, o: number, opts: Lights.WashOpts = {}) { Lights.wash(Lights.frame(this.pen.k, this.e), s, y, o, { color: 0xffe0b8, ...opts }); }
  chamfer(f: Surf, a: number, b: number, y: number, o = 0, c = 0.25, ma = 0, mb = 0) {
    this.quad(f, [[a, y, o], [b, y, o], [b - mb * c, y - c, o - c], [a + ma * c, y - c, o - c]], [0, -1, 1]);
  }
  kit(f: Surf) { return new Face(this.m, this.e).paint(f); }
  get signs() { return Signs.frame(this.pen.k, this.e); }
  get yard() { return Garage.frame(this.pen.k, this.e); }
  glazing(a: number, b: number, lo: number, hi: number, n: number, f: Surf, tr = 0, o = 0.015, depth = 0.16, mount: 'cut' | 'open' = 'cut') {
    Windows.window(Windows.on(this.pen.k, this.e), { s0: a, s1: b, y0: lo, y1: hi }, {
      lights: this.near ? n : Math.min(n, 2), kind: 'fixed', frame: f, frameW: 0.055, mullion: 0.055, o, depth, mount, sill: false, lit: 1,
      ...(tr && this.near ? { transom: tr } : {}),
    });
  }
  filmed(a: number, b: number, lo: number, hi: number, n: number, f: Surf, c: number, o = 0.015, depth = 0.16, mount: 'cut' | 'open' = 'cut') {
    const k = this.pen.k, deep = this.near && k.fine, g = deep ? o - depth : o + 0.015, w = (b - a) / n;
    if (this.pen.lod > 1) { this.face(paint(c), a, b, lo, hi, g); return; }
    if (!deep) {
      for (let i = 0; i < n; i++) this.sheen(c, a + i * w, a + (i + 1) * w, lo, hi, g, i + Math.round(a));
      for (let i = 0; i <= n; i++) { const x = Math.min(b - 0.04, Math.max(a + 0.04, a + i * w)); this.face(f, x - 0.04, x + 0.04, lo, hi, g + 0.02); }
      this.face(f, a, b, lo, lo + 0.08, g + 0.02); this.face(f, a, b, hi - 0.08, hi, g + 0.02);
      return;
    }
    Windows.window(Windows.on(k, this.e), { s0: a, s1: b, y0: lo, y1: hi }, {
      lights: n, kind: 'fixed', frame: f, frameW: 0.055, mullion: 0.055, o, depth, mount, sill: false, lit: 0, fill: 'frosted', fillSurf: paint(c),
    });
    for (let i = 0; i < n; i++) this.sheen(c, a + i * w, a + (i + 1) * w, lo, hi, g + 0.014, i + Math.round(a));
  }
  pack(s: number, y: number) {
    this.wash(s, y, 0.25, { shape: 'down', range: 7, spread: 110, intensity: 1.2 });
    if (!this.near) { this.blk(BRONZE, s - 0.17, s + 0.17, y, y + 0.3, 0.18, true); this.face(GLOW, s - 0.13, s + 0.13, y + 0.03, y + 0.18, 0.19); return; }
    const Y = this.Y + y;
    this.kit(BRONZE).bracket(s - 0.18, s + 0.18, [[0, Y + 0.32], [0.2, Y + 0.24], [0.2, Y + 0.18], [0.17, Y + 0.18]]);
    this.kit(GLOW).bracket(s - 0.15, s + 0.15, [[0.17, Y + 0.18], [0.09, Y + 0.03], [0, Y + 0.03]]);
  }
  door(s: number, g: number, leaf: Surf, w = 0.96, o = 0.015) {
    craftDoor(this.pen.k, { e: this.e, s0: s - w / 2, s1: s + w / 2, y0: g, y1: g + 2.15 }, {
      kind: 'steel', color: leaf, frame: BRONZE, leaves: w > 1.3 ? 2 : 1, handle: 'lever', latch: 'right', kick: true, o, keep: true,
    });
  }
  spout(s: number, top: number, f: Surf = BRONZE) {
    const g = this.g(s, 0.3);
    this.blk(f, s - 0.06, s + 0.06, g + 0.2, top - 0.3, 0.1);
    this.blk(f, s - 0.2, s + 0.2, top - 0.35, top, 0.22);
    if (!this.near) return;
    this.beam(f, [s, g + 0.24, 0.05], [s, g + 0.1, 0.3], 0.11);
    if (this.close) for (let y = g + 1; y < top - 0.6; y += 1.6) this.blk(dim(f, 0.85), s - 0.08, s + 0.08, y, y + 0.04, 0.11);
  }
  vent(s: number, y: number, w = 0.6, h = 0.5) {
    if (!this.near) return;
    const a = s - w / 2, b = s + w / 2, lo = y - h / 2, hi = y + h / 2, fr = paint(0x7d7468);
    this.blk(fr, a, b, lo, hi, 0.06, true);
    this.face(paint(0x4c4a47, SURF.louver), a + 0.05, b - 0.05, lo + 0.05, hi - 0.05, 0.066);
    if (!this.close) return;
    for (let q = lo + 0.1; q < hi - 0.08; q += 0.09) this.quad(dim(fr, 0.9), [[a + 0.05, q, 0.1], [b - 0.05, q, 0.1], [b - 0.05, q + 0.06, 0.066], [a + 0.05, q + 0.06, 0.066]], [0, 1, 1]);
    this.blk(fr, a - 0.03, b + 0.03, hi, hi + 0.03, 0.12);
  }
  outlet(s: number, y: number, w = 0.5) {
    if (!this.near) return;
    this.hood(GALV, s - w / 2, s + w / 2, [[0, y + w * 0.5], [w * 0.45, y + w * 0.2], [w * 0.7, y - w * 0.35], [0, y - w * 0.35]]);
    this.slab(IRON, s - w / 2 + 0.04, s + w / 2 - 0.04, y - w * 0.35 - 0.005, 0.04, w * 0.7 - 0.04, -1);
  }
}
