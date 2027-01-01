import { Face, JOINT, NO, hash, joints, lathe, type Q2 } from '../realism/brickwork-kit.ts';
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { MODE, ROOM, SURF, TRIM, at, edgeAB, pt2, material, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Win } from './_api.ts';

export { NO, hash, JOINT, joints, FIN, FINISH, type Q2 };
const TURNED = joints(JOINT.stone, 19.9), MID = 10;
const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });

export const BRICK = S(0xb67a64, SURF.brick);
export function layBrick() {
  const b = material('brick_flemish_flecked', '#b67a64', BRICK); BRICK.c = b.c; BRICK.s = b.s;
  const a = material('limestone_coursed', '#d6ccb6', ASHLAR); ASHLAR.c = a.c; ASHLAR.s = a.s;
}
const MORTAR = S(0xa8948a);
export const LIME = S(0xd8cfba, SURF.dressed);
export const ASHLAR = S(0xd2c8b2, SURF.stone);
export const EAVE = S(0x3a302a);
export const SLATE = S(0x77767a, SURF.slate);
export const COPPER = S(0x6f9c8a, SURF.copper);
export const VERD = S(0x6e9a88);
export const IRON = S(0x26282a, SURF.metal);
export const WALNUT = S(0x6e3c24);
export const BRASS = S(0xa88c58, SURF.metal);
export const WHITE = S(0xe6e4dc);
export const OPAL = S(0xfff0d8, SURF.lamp);
export const paint = S;

export type Span = [number, number];
export interface Rect { s0: number; s1: number; y0: number; y1: number }
export interface Arch { s: number; hw: number; y: number; h: number; splay: number }

export function outside(a: number, b: number, gaps: Span[]): Span[] {
  const out: Span[] = [];
  let t = a;
  for (const [p, q] of [...gaps].sort((x, y) => x[0] - y[0])) {
    if (q <= t) continue;
    if (p >= b) break;
    if (p > t + 0.01) out.push([t, p]);
    t = Math.max(t, q);
  }
  if (b > t + 0.01) out.push([t, b]);
  return out;
}

export interface Row { a: number; n: number; bw: number; y: number; win: Win; id: number; wall: Surf; k: number }
export const PAD = 0.08;
export const centres = (r: Row) => Array.from({ length: r.n }, (_, i) => r.a + (i + 0.5) * r.bw);

export function winOf(w: number, h: number, o: Partial<Win> = {}): Win {
  return {
    mode: MODE.punched, floorH: h + 2 * PAD, w, h, sill: PAD, recess: 0.2, deep: true, cols: 1, rows: 2,
    trim: LIME.c, trimBits: TRIM.rail, frame: 0xe8e6de, frameW: 0.08, seed: 115, lit: 0.6, room: ROOM.office, base: -0.8,
    band: 0, glass: 0x4a5860, group: 1, shutter: 0x6b4a22, accent: 0x5b352e, lift: 0, fit: 0, uneven: 0, barred: true, cut: 1, ...o,
  };
}

function clipTo(pts: Q2[], l: number, r: number, lo: number, hi: number): Q2[] {
  for (const [ax, v, d] of [[0, l, 1], [0, r, -1], [1, lo, 1], [1, hi, -1]]) {
    const out: Q2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length], da = (A[ax] - v) * d, db = (B[ax] - v) * d;
      if (da >= 0) out.push(A);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); }
    }
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}

export class Pen {
  readonly k: MassSite; readonly m: MeshBuf; readonly e: Edge; readonly F: Face; readonly base: number;
  readonly near: boolean; readonly fine: boolean; readonly far: boolean; readonly lod: number;
  readonly plain: boolean;
  constructor(k: MassSite, e: Edge, o0 = 0, plain = false) {
    this.k = k; this.m = k.m; this.e = e; this.base = k.model.base; this.lod = k.lod; this.plain = plain;
    this.near = k.lod === 0 && k.fine; this.fine = this.near && k.close && !plain; this.far = k.lod >= 2;
    this.F = new Face(k.m, e); this.F.o0 = o0; this.F.gr = k.gr; this.F.lite = !this.near; this.F.dv = -k.mass.y0;
  }
  get o0() { return this.F.o0; }
  set o0(v: number) { this.F.o0 = v; }
  on(s: Surf, tone = 1, pat = 0) { this.F.paint(s, pat, tone); return this; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.base + y, o + this.F.o0); }

  front(s0: number, s1: number, y0: number, y1: number, o: number, k0 = 1, k1 = k0) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.F.front(s0, s1, y0 + this.base, y1 + this.base, o, k0, k1);
  }
  box(s0: number, s1: number, y0: number, y1: number, d: number, skip = 0, back = 0) {
    if (this.far) return this.front(s0, s1, y0, y1, d + 0.06);
    if (!this.fine && d - back <= 0.09) return this.front(s0, s1, y0, y1, d);
    if (Math.min(s1 - s0, y1 - y0) > 0.3) this.F.block(s0, s1, y0 + this.base, y1 + this.base, d, 0, skip, back);
    else this.F.slab(s0, s1, y0 + this.base, y1 + this.base, d, skip, back);
  }
  cut(s0: number, s1: number, y0: number, y1: number, d: number, skip = 0, back = 0, b = 0.015) {
    if (this.far) return this.front(s0, s1, y0, y1, d + 0.06);
    if (!this.fine && d - back <= 0.09) return this.front(s0, s1, y0, y1, d);
    if (this.fine) this.F.block(s0, s1, y0 + this.base, y1 + this.base, d, b, skip, back);
    else this.F.slab(s0, s1, y0 + this.base, y1 + this.base, d, skip, back);
  }
  quad(a: number[], b: number[], c: number[], d: number[], ds: number, dy: number, dO: number, k0 = 1, k1 = k0) {
    const u = (q: number[]) => [q[0], q[1] + this.base, q[2]];
    this.F.quad(u(a), u(b), u(c), u(d), ds, dy, dO, k0, k1);
  }
  cheek(s: number, y0: number, y1: number, a: number, b: number, dir: number, k0 = 0.8, k1 = 0.95) {
    this.quad([s, y0, a], [s, y1, a], [s, y1, b], [s, y0, b], dir, 0, 0, k0, k1);
  }
  lid(s0: number, s1: number, y: number, a: number, b: number, up = 1, k0 = 0.85, k1 = 1) {
    this.quad([s0, y, a], [s1, y, a], [s1, y, b], [s0, y, b], 0, up, 0, k0, k1);
  }
  prism(pts: Q2[], d: number, back = 0, b = 0.01) {
    const P = pts.map(([s, y]): Q2 => [s, y + this.base]);
    if (this.far) { this.F.prism(P, d + 0.06, 0, d + 0.06, () => true); return; }
    this.F.prism(P, d, this.fine ? b : 0, back);
  }
  run(s0: number, s1: number, prof: Q2[], ends = 3) {
    if (s1 - s0 < 0.02) return;
    let top = 0; for (const q of prof) top = Math.max(top, q[0]);
    const y0 = prof[0][1], y1 = prof[prof.length - 1][1];
    if (this.far) return this.front(s0, s1, y0, y1, top + 0.06);
    const P: Q2[] = this.near || prof.length <= 4 ? prof : prof[0][0] ? [[top, y0], [top, y1 - 0.03], [0, y1]] : [[0, y0], [top, y0], [top, y1 - 0.03], [0, y1]];
    this.F.run(s0, s1, P.map(([o, y]): Q2 => [o, y + this.base]), ends);
  }
  frame(s0: number, s1: number, y0: number, y1: number, w: number, d: number, back = 0) {
    if (this.far) return;
    const b = this.base;
    const prof: Q2[] = this.fine ? [[0, back], [w * 0.25, d], [w * 0.8, d], [w, back]] : [[0, back], [w * 0.3, d], [w, back]];
    this.F.sweep([[s0, y0 + b], [s0, y1 + b], [s1, y1 + b], [s1, y0 + b], [s0, y0 + b]], prof, false, true);
  }
  rim(s0: number, s1: number, y0: number, y1: number, w: number, o: number) { this.front(s0 - w, s1 + w, y0 - w, y1 + w, o); }
  sweep(path: Q2[], prof: Q2[], ends = true, closed = false) {
    if (!this.far) this.F.sweep(path.map(([s, y]): Q2 => [s, y + this.base]), prof, ends, closed);
  }
  stroke(a: Q2, b: Q2, w: number, o: number) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (-(b[1] - a[1]) / l) * w / 2, y = ((b[0] - a[0]) / l) * w / 2;
    this.quad([a[0] - x, a[1] - y, o], [b[0] - x, b[1] - y, o], [b[0] + x, b[1] + y, o], [a[0] + x, a[1] + y, o], 0, 0, 1);
  }
  lathe(s: number, o: number, prof: Q2[], surf: Surf, n = 10) {
    const [x, z] = pt2(this.e, s, o + this.F.o0);
    this.m.paint(surf);
    lathe(this.m, x, z, prof.map(([r, y]): Q2 => [r, y + this.base]), n, surf.c);
  }
  beam(a: number[], b: number[], w: number, surf: Surf) { this.m.paint(surf).beam(this.p(a[0], a[1], a[2]), this.p(b[0], b[1], b[2]), w); }
  solid(s0: number, s1: number, y0: number, y1: number, a: number, b: number, surf: Surf, open = 0) {
    this.m.paint(surf).ebox(this.e, s0, s1, y0 + this.base, y1 + this.base, a + this.F.o0, b + this.F.o0, open);
  }
  poly(pts: number[][], ds: number, dy: number, dO: number, surf: Surf) {
    const e = this.e;
    this.m.paint(surf).faceTo(pts.map((q) => this.p(q[0], q[1], q[2])), e.tx * ds + e.nx * dO, dy, e.tz * ds + e.nz * dO);
  }

  glass(s0: number, s1: number, y0: number, y1: number, o: number, frame = IRON.c, cols = 1, rows = 1, lit = 0.9, v = 0, bars?: [number, number]) {
    const w = Math.round((s1 - s0) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
    const room = lit >= 0.9 ? ROOM.hall : ROOM.office;
    const id = this.k.kit.id(`mse${w}|${h}|${frame}|${cols}|${rows}|${lit}${bars ? `|${bars}` : ''}`, {
      mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: bars?.[0] ?? 0, frame, frameW: bars?.[1] ?? 0.05,
      seed: 3, lit, room, band: 0, glass: 0x3a464c, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25,
    });
    const m = this.m, col = m.col, surf = m.surf, style = m.style, bay = m.bay;
    m.paint(S(frame), id, s1 - s0).wall(this.e, s0, s1, y0 + this.base, y1 + this.base, (v % 13) * (s1 - s0), 0, o + this.F.o0);
    m.col = col; m.surf = surf; m.style = style; m.bay = bay;
  }

  glazed(s0: number, s1: number, y0: number, y1: number, rows: Row[], wall: Surf, holes: Rect[] = []) {
    const m = this.m, b = this.base, o = this.F.o0;
    const e = o ? edgeAB(pt2(this.e, 0, o), pt2(this.e, this.e.len, o)) : this.e;
    const cell = (r: Row) => ({ s0: r.a, s1: r.a + r.n * r.bw, y0: r.y - r.win.sill + b, y1: r.y - r.win.sill + r.win.floorH + b });
    const f = m.facade;
    if (f?.whole) f.fittings();
    m.cuts = { e, list: [...rows.map(cell), ...holes.map((h) => ({ ...h, y0: h.y0 + b, y1: h.y1 + b }))] };
    m.paint(wall, 0, this.k.gr).wall(e, s0, s1, y0 + b, y1 + b, s0, y0 + b - this.k.mass.y0);
    m.cuts = null;
    for (const r of rows) { const c = cell(r); m.paint(r.wall, r.id, r.bw).wall(e, c.s0, c.s1, c.y0, c.y1, (r.k % 20) * r.bw, 0); }
    if (f?.whole) f.leave();
  }
  seat(w: Win) { const f = this.m.facade; return f?.whole ? -Math.max(0, Math.min(0.45, w.recess) - 0.05) : 0; }


  jack(s: number, hw: number, y: number, h: number, splay: number, d: number, laid = false) {
    if (this.far) return;
    const F = this.F, b = this.base, X = hw + splay, span = hw + X, n = Math.max(5, Math.round(span / 0.078)), pitch = span / n;
    const du = F.du, dv = F.dv; F.du = F.dv = 0;
    const at = (t: number, v: number) => s + t * (hw + splay * v);
    if (laid && this.fine) {
      this.on(MORTAR);
      this.m.q(F.v(s - hw, y + b, d - 0.006, 0, 0, 1, 1), F.v(s + hw, y + b, d - 0.006, 0, 0, 1, 1), F.v(s + X, y + h + b, d - 0.006, 0, 0, 1, 0.85), F.v(s - X, y + h + b, d - 0.006, 0, 0, 1, 0.85));
      const g = 0.0055 / (span / 2), gv = 0.0055 / h, pat = joints(JOINT.brick, 1.9), rows = h > 0.5 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const t0 = -1 + (2 * i) / n + (i ? g : 0), t1 = -1 + (2 * (i + 1)) / n - (i < n - 1 ? g : 0);
        const cuts = rows === 3 ? (i % 2 ? [0, 0.36, 0.72, 1] : [0, 0.2, 0.58, 1]) : i % 2 ? [0, 0.62, 1] : [0, 0.38, 1];
        for (let j = 0; j < cuts.length - 1; j++) {
          const v0 = cuts[j] + (j ? gv : 0), v1 = cuts[j + 1] - (j < cuts.length - 2 ? gv : 0), r = hash(s + i * 0.37, y, j + 11);
          F.paint(BRICK, pat, r > 0.93 ? 0.7 : 0.82 + r * 0.24);
          const u = 0.95 + Math.floor(r * 300) * 1.9, w = r * 40, k0 = 1 - 0.08 * v0, k1 = 1 - 0.08 * v1, du1 = pitch * 0.4, dv1 = h * (v1 - v0) * 0.4;
          this.m.q(F.v(at(t0, v0), y + h * v0 + b, d, 0, 0, 1, k0, u, w), F.v(at(t1, v0), y + h * v0 + b, d, 0, 0, 1, k0, u + du1, w),
            F.v(at(t1, v1), y + h * v1 + b, d, 0, 0, 1, k1, u + du1, w + dv1), F.v(at(t0, v1), y + h * v1 + b, d, 0, 0, 1, k1, u, w + dv1));
        }
      }
      F.paint(BRICK, 0, 0.9);
    } else {
      F.paint(BRICK, joints(JOINT.brick, pitch), 1.02);
      const u0 = Math.floor(hash(s, y, 3) * 200) * pitch, parts = this.near && !this.plain ? 4 : 1, i0 = this.m.nv;
      for (let i = 0; i <= parts; i++) {
        const t = (2 * i) / parts - 1, u = u0 + (i / parts) * span;
        F.v(at(t, 0), y + b, d, 0, 0, 1, 0.95, u, 0); F.v(at(t, 1), y + h + b, d, 0, 0, 1, 1, u, h);
      }
      for (let i = 0; i < parts; i++) { const a = i0 + i * 2; this.m.q(a, a + 2, a + 3, a + 1); }
    }
    F.du = du; F.dv = dv; this.m.style = 0;
    if (this.fine) this.lid(s - hw, s + hw, y, 0, d, -1, 0.7, 0.85);
  }
  soldiers(s0: number, s1: number, y0: number, y1: number, d = 0.02) {
    if (this.far) return;
    const F = this.F;
    F.paint(BRICK, joints(JOINT.brick, (s1 - s0) / Math.max(2, Math.round((s1 - s0) / 0.075))));
    F.du = -s0;
    this.front(s0, s1, y0, y1, d);
    F.du = 0; this.m.style = 0;
  }
  grain(s0: number, s1: number, y0: number, y1: number, o: number, k = 1, up = false, k0 = 1, k1 = k0) {
    const F = this.F, b = this.base;
    const V = (x: number, y: number, g: number) => F.v(x, y + b, o, 0, 0, 1, g, (up ? y : x) * k, (up ? x : y) * k);
    this.m.q(V(s0, y0, k0), V(s1, y0, k0), V(s1, y1, k1), V(s0, y1, k1));
  }
  flat(pts: Q2[], o: number, k = 1) {
    if (pts.length < 3) return;
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const A = pts[i], B = pts[(i + 1) % pts.length]; area += A[0] * B[1] - B[0] * A[1]; }
    const i0 = this.m.nv;
    for (const [s, y] of pts) this.F.v(s, y + this.base, o, 0, 0, 1, k);
    for (let i = 1; i < pts.length - 1; i++) if (area > 0) this.m.tri(i0, i0 + i, i0 + i + 1); else this.m.tri(i0, i0 + i + 1, i0 + i);
  }
  cord(path: Q2[], w: number, d: number, o = 0, w1 = w) {
    const n = path.length, F = this.F, b = this.base, i0 = this.m.nv;
    for (let i = 0; i < n; i++) {
      const A = path[Math.max(0, i - 1)], B = path[Math.min(n - 1, i + 1)], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const nx = -(B[1] - A[1]) / l, ny = (B[0] - A[0]) / l, h = (w + ((w1 - w) * i) / (n - 1)) / 2, [s, y] = path[i];
      F.v(s - nx * h, y - ny * h + b, o + d, -nx * 0.85, -ny * 0.85, 0.53, 0.95);
      F.v(s + nx * h, y + ny * h + b, o + d, nx * 0.85, ny * 0.85, 0.53, 0.95);
    }
    for (let i = 0; i < n - 1; i++) { const a = i0 + i * 2; this.m.q(a, a + 2, a + 3, a + 1); }
  }
  dome(s: number, y: number, rx: number, ry: number, d: number, o = 0, n = 8, rings = 1, k = 1) {
    const F = this.F, b = this.base + y, i0 = this.m.nv;
    for (let j = 0; j < rings; j++) {
      const a = (j / rings) * 1.5708, c = Math.cos(a), sn = Math.sin(a);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 6.2832, cs = Math.cos(t), ss = Math.sin(t), l = Math.hypot(c, sn + 0.25);
        F.v(s + cs * rx * c, b + ss * ry * c, o + d * sn, (cs * c) / l, (ss * c) / l, (sn + 0.25) / l, k * (0.74 + 0.3 * sn));
      }
    }
    const top = F.v(s, b, o + d, 0, 0, 1, k * 1.06);
    for (let i = 0; i < n; i++) {
      const q = (i + 1) % n;
      for (let j = 0; j < rings - 1; j++) this.m.q(i0 + j * n + i, i0 + j * n + q, i0 + (j + 1) * n + q, i0 + (j + 1) * n + i);
      this.m.tri(i0 + (rings - 1) * n + i, i0 + (rings - 1) * n + q, top);
    }
  }
  panel(s: number, hw: number, y0: number, y1: number, rich: boolean, laid = false) {
    if (this.far) return;
    const t = 0.1, a = s - hw, c = s + hw, l = a + t, r = c - t, lo = y0 + t, hi = y1 - t, F = this.F, mid = (lo + hi) / 2;
    if (!this.near) { this.on(BRICK, 0.86).front(a, c, y0, y1, 0.02); return; }
    if (this.fine && laid) {
      this.on(BRICK, 1.05);
      this.box(a, c, y0, lo, 0.05, NO.left | NO.right); this.box(a, c, hi, y1, 0.05, NO.top | NO.left | NO.right);
      this.box(a, l, lo, hi, 0.05, NO.top | NO.bottom | NO.left); this.box(r, c, lo, hi, 0.05, NO.top | NO.bottom | NO.right);
    } else this.on(BRICK, 1.08).front(a, c, y0, y1, 0.015);
    if (!rich) { this.on(BRICK, 0.72).front(l, r, lo, hi, 0.03); return; }
    const u = 0.1, q = u * Math.SQRT1_2;
    if (!laid || !this.fine) {
      const n = Math.max(2, 2 * Math.round((r - l) / 0.42)), w = (r - l) / n, b = this.base;
      F.paint(BRICK, TURNED, 0.98);
      const du = F.du, dv = F.dv; F.du = F.dv = 0;
      for (let i = 0; i < n; i++) {
        const x0 = l + i * w, x1 = x0 + w, d = i % 2 ? -1 : 1;
        const V = (x: number, y: number, k: number) => F.v(x, y + b, 0.025, 0, 0, 1, k, MID + ((x - s) * d + (y - mid)) * Math.SQRT1_2 + (i % 4), MID + ((x - s) * d - (y - mid)) * Math.SQRT1_2);
        this.m.q(V(x0, lo, 1), V(x1, lo, 1), V(x1, hi, 0.88), V(x0, hi, 0.88));
      }
      F.du = du; F.dv = dv; this.m.style = 0;
      return;
    }
    this.on(MORTAR, 0.95).front(l, r, lo, hi, 0.012, 0.95, 0.8);
    const g = 0.007 / u, reach = Math.ceil((r - l + hi - lo) / u / 2) + 3, pat = joints(JOINT.brick, 1.9);
    const at2 = (x: number, y: number): Q2 => [s + (x - y) * q, mid + (x + y) * q];
    const lay = (x0: number, v0: number, w: number, h: number) => {
      const [cx, cy] = at2(x0 + w / 2, v0 + h / 2);
      if (cx < l - u * 1.2 || cx > r + u * 1.2 || cy < lo - u * 1.2 || cy > hi + u * 1.2) return;
      const pts = clipTo([at2(x0 + g, v0 + g), at2(x0 + w - g, v0 + g), at2(x0 + w - g, v0 + h - g), at2(x0 + g, v0 + h - g)], l, r, lo, hi);
      if (pts.length < 3) return;
      const n = hash(x0, v0, 7);
      F.paint(BRICK, pat, n > 0.9 ? 0.8 : 0.92 + n * 0.2);
      F.du = 0.5 - s + (Math.floor(n * 40) + 200) * 1.9;
      this.flat(pts, 0.022);
    };
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
      const x = i + 2 * j, y = i - 2 * j;
      lay(x, y, 2, 1); lay(x + 2, y - 1, 1, 2);
    }
    F.du = 0; this.m.style = 0;
  }
  rusticate(s0: number, s1: number, y0: number, y1: number, holes: Rect[], arches: Arch[] = [], wrap0 = false, wrap1 = false) {
    if (this.far || (!this.near && this.plain)) return;
    const n = Math.max(1, Math.round((y1 - y0) / 0.42)), h = (y1 - y0) / n, g = this.near ? 0.068 : 0.1;
    const near = holes.filter((q) => q.s1 > s0 && q.s0 < s1), heads = arches.filter((q) => q.s + q.hw + q.splay > s0 && q.s - q.hw - q.splay < s1);
    const F = this.F, b = this.base, D = 0.012;
    for (let i = 0; i < n; i += this.near ? 1 : 2) {
      const top = y0 + (i + 1) * h, lo = top - g, mid = top - g / 2, gaps: Span[] = [];
      for (const q of near) if (q.y0 < mid && q.y1 > mid) gaps.push([q.s0, q.s1]);
      const cut = heads.filter((q) => mid > q.y && mid < q.y + q.h);
      const half = (q: Arch, y: number) => q.hw + (q.splay * Math.min(1, Math.max(0, (y - q.y) / q.h)));
      for (const q of cut) gaps.push([q.s - half(q, mid), q.s + half(q, mid)]);
      const end = (x: number, y: number) => {
        for (const q of cut) { const w = half(q, mid); if (Math.abs(Math.abs(x - q.s) - w) < 1e-3) return q.s + Math.sign(x - q.s) * half(q, y); }
        return x;
      };
      for (const [p, q] of outside(s0, s1, gaps)) {
        if (q - p < 0.06) continue;
        const l = wrap0 && p <= s0 + 0.01 ? -D : 0, r = wrap1 && q >= s1 - 0.01 ? D : 0;
        this.on(BRICK, 0.6);
        if (this.fine) {
          const A = F.v(end(p, lo) + l, lo + b, D, 0, 0.35, 0.94, 1.25), B = F.v(end(q, lo) + r, lo + b, D, 0, 0.35, 0.94, 1.25);
          const C = F.v(end(q, top) + r, top + b, D, 0, -0.45, 0.89, 0.85), E = F.v(end(p, top) + l, top + b, D, 0, -0.45, 0.89, 0.85);
          this.m.q(A, B, C, E);
        } else this.front(p, q, lo, top, 0.02);
      }
    }
  }
  sill(s0: number, s1: number, y: number) {
    if (this.far) return;
    this.on(LIME);
    if (this.fine) this.run(s0, s1, [[0, y - 0.13], [0.09, y - 0.13], [0.09, y - 0.035], [0, y]], 0);
    else if (this.near && !this.plain) this.F.slab(s0, s1, y - 0.13 + this.base, y + this.base, 0.09, NO.top | NO.left | NO.right);
    else this.front(s0, s1, y - 0.13, y, 0.06);
  }
  ac(s: number, hw: number, y: number, h: number, w: Win, high: boolean, v: number) {
    if (this.far) return;
    const kind = Math.floor(v * 4) % 4, U = UNITS[kind], r = hash(s, v * 50, 9);
    const back = this.seat(w), body = S(U.c), bw = U.w, bh = U.h, d = U.d;
    const rail = y + h / 2, y0 = high ? rail + 0.05 : y + 0.09, x = s + (r - 0.5) * 0.2;
    const f0 = high ? rail + 0.03 : y + 0.07, tall = high && r < 0.35, f1 = tall ? y + h - 0.07 : y0 + bh + 0.05;
    const fill = back < 0 ? back + 0.06 : 0.02, filler = S(U.fill);
    if (!this.near) {
      this.on(filler).front(s - hw + 0.07, s + hw - 0.07, f0, f1, fill, 0.92, 0.85);
      this.on(body).front(x - bw, x + bw, y0, y0 + bh, 0.3); return;
    }
    this.on(filler);
    if (this.fine) {
      this.front(s - hw + 0.07, x - bw, f0, f1, fill, 0.8, 0.95); this.front(x + bw, s + hw - 0.07, f0, f1, fill, 0.8, 0.95);
      if (tall) this.on(filler, 0.93).front(x - bw, x + bw, y0 + bh, f1, fill);
    } else this.front(s - hw + 0.07, s + hw - 0.07, f0, f1, fill, 0.92, 0.85);
    this.on(body, 1, FIN.enamel);
    this.F.du = r * 20;
    this.box(x - bw, x + bw, y0, y0 + bh, d, this.fine ? 0 : NO.top, fill);
    this.F.du = 0;
    const e = U.e, g0 = x - bw + e, g1 = x + bw - e, v0 = y0 + e, v1 = y0 + bh - e, o = d + 0.006;
    this.on(S(U.g), 1, joints(JOINT.dentil, U.pitch));
    this.grain(g0, g1, v0, v1, o, 1, !U.upright);
    if (!this.fine) return;
    this.on(body, 0.96, FIN.enamel);
    if (kind === 1) this.front(x - 0.015, x + 0.015, v0, v1, o + 0.005);
    else if (kind === 2) { const m = v0 + (v1 - v0) * 0.62; this.front(g0, g1, m, m + 0.035, o + 0.005); }
    else if (kind === 3) this.front(g0, g1, v1 - 0.07, v1 - 0.05, o + 0.005);
    else this.on(S(0x55585a)).front(g1 - 0.11, g1 - 0.02, v0 + 0.03, v0 + 0.1, o + 0.005);
    this.on(S(0x8a8070), 1, FIN.enamel).front(x - bw, x + bw, y0, y0 + e * 0.7, o, 0.85, 1);
    this.on(S(0x8a8a88), 1, FIN.coil);
    this.cheek(x - bw - 0.005, v0 + 0.02, v1 - 0.02, 0.03, d - 0.07, -1, 0.9, 0.9); this.cheek(x + bw + 0.005, v0 + 0.02, v1 - 0.02, 0.03, d - 0.07, 1, 0.9, 0.9);
  }
}

const UNITS = [
  { c: 0xd8d5cb, fill: 0xc4c2ba, g: 0xb4b2aa, w: 0.32, h: 0.4, d: 0.32, e: 0.045, pitch: 0.022, upright: false },
  { c: 0xc9bfa8, fill: 0xa89c84, g: 0xa39a86, w: 0.34, h: 0.42, d: 0.36, e: 0.05, pitch: 0.026, upright: true },
  { c: 0xc2c4c2, fill: 0xd0cec6, g: 0x8e9294, w: 0.29, h: 0.36, d: 0.28, e: 0.04, pitch: 0.02, upright: false },
  { c: 0xd2cbbb, fill: 0x8f8a80, g: 0xa8a294, w: 0.33, h: 0.38, d: 0.34, e: 0.055, pitch: 0.024, upright: false },
];

export interface Erasure { e: Edge; s0: number; s1: number; y0: number; y1: number; o0: number; o1: number }

const REACH = 3 * 1500;

export function erase(m: MeshBuf, boxes: Erasure[]) {
  if (!boxes.length) return;
  const f = m.f, idx = m.idx, stop = Math.max(0, m.ni - REACH);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (const B of boxes) {
    lo = Math.min(lo, B.y0); hi = Math.max(hi, B.y1);
    for (const s of [B.s0, B.s1]) for (const o of [B.o0, B.o1]) {
      const [x, z] = pt2(B.e, s, o);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
  }
  for (let i = m.ni - 3; i >= stop; i -= 3) {
    const v = idx[i] * 10, x = f[v], y = f[v + 1], z = f[v + 2];
    if (x < x0 || x > x1 || z < z0 || z > z1 || y < lo || y > hi) continue;
    for (const B of boxes) {
      const e = B.e;
      let out = -1, j = 0;
      for (; j < 3; j++) {
        const w = idx[i + j] * 10, dx = f[w] - e.a[0], dz = f[w + 2] - e.a[1], h = f[w + 1];
        const s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
        if (s < B.s0 || s > B.s1 || h < B.y0 || h > B.y1 || o < B.o0 || o > B.o1) break;
        if (o > out) out = o;
      }
      if (j === 3 && out > 0.01) { idx[i + 1] = idx[i + 2] = idx[i]; break; }
    }
  }
}

export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });

export interface Worn { e: Edge; drips: number[]; seed: number }

export function weather(m: MeshBuf, i0: number, walls: Worn[], top: number, foot: number, unit: number, deep = 0.3) {
  const end = m.ni, keep = [m.col, m.surf, m.bay, m.style];
  for (let i = i0; i < end; i += 3) {
    const a = m.idx[i], b = m.idx[i + 1], c = m.idx[i + 2], d = m.idx[i + 5];
    if (i + 5 >= end || m.idx[i + 3] !== a || m.idx[i + 4] !== c) continue;
    i += 3;
    const f = m.f;
    const A = a * 10, B = b * 10, C = c * 10, D = d * 10;
    if (Math.abs(f[A + 1] - f[B + 1]) > 1e-3 || Math.abs(f[C + 1] - f[D + 1]) > 1e-3 || f[C + 1] - f[A + 1] < 0.1) continue;
    const len = Math.hypot(f[B] - f[A], f[B + 2] - f[A + 2]);
    if (len < 1) continue;
    const W = walls.find(({ e }) => {
      const dx = (f[A] + f[B]) / 2 - e.a[0], dz = (f[A + 2] + f[B + 2]) / 2 - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
      return s > 0 && s < e.len && o > 0 && o < 0.9 && f[A + 3] * e.nx + f[A + 5] * e.nz > 0.5;
    });
    if (!W) continue;
    const e = W.e, s0 = (f[A] - e.a[0]) * e.tx + (f[A + 2] - e.a[1]) * e.tz;
    const pitch = unit ? e.len / Math.max(1, Math.round(e.len / unit)) : len, jointed = unit > 0 && f[A + 9] < 0;
    const u0 = f[A + 6], du = (f[B + 6] - u0) / len;
    const stains = W.drips.filter((x) => x > s0 - 0.3 && x < s0 + len + 0.3).map((x) => {
      const r = hash(x, W.seed, 3);
      return { x: x + (r - 0.5) * 0.12, w: 0.16 + hash(x, W.seed, 5) * 0.22, k: deep * (0.6 + 0.6 * hash(W.seed, x, 4)) };
    });
    const stainAt = (x: number) => { let k = 0; for (const q of stains) k = Math.max(k, q.k * Math.max(0, 1 - Math.abs(x - q.x) / q.w)); return k; };
    const src = [A, B, C, D].map((q) => Array.from(f.subarray(q, q + 10))), col = [a, b, c, d].map((q) => Array.from(m.c.subarray(q * 4, q * 4 + 4)));
    m.surf = col[0][3]; m.bay = src[0][8]; m.style = src[0][9];
    const vert = (p: number, q: number, x: number, tone: number) => {
      const P = src[p], Q = src[q], t = (x - s0) / len, L = (j: number) => P[j] + (Q[j] - P[j]) * t, y = P[1];
      const down = Math.min(1, Math.max(0, (top - y) / (top - foot))), k = stainAt(x) * (1 - 0.5 * down);
      const g = tone * (1 - k);
      const ch = (j: number, w: number) => Math.min(255, Math.round((col[p][j] + (col[q][j] - col[p][j]) * t) * g * w));
      m.col = (ch(0, 1) << 16) | (ch(1, 1 - k * 0.1) << 8) | ch(2, 1 - k * 0.25);
      return m.v(L(0), y, L(2), P[3], P[4], P[5], L(6), P[7]);
    };
    m.idx[i - 2] = m.idx[i - 1] = a; m.idx[i + 1] = m.idx[i + 2] = a;
    const off = jointed ? (((u0 % pitch) + pitch) % pitch) / du : 0;
    let x0 = s0, n = 0;
    while (x0 < s0 + len - 1e-3) {
      const x1 = Math.min(s0 + len, s0 + (++n) * pitch - off);
      if (x1 - x0 < 1e-3) continue;
      const tone = unit ? 0.86 + 0.2 * hash(Math.round((x0 + x1) * 2), W.seed, 8) : 1;
      const st = [x0];
      for (const q of stains) for (const x of [q.x - q.w, q.x, q.x + q.w]) if (x > x0 + 0.04 && x < x1 - 0.04) st.push(x);
      st.push(x1); st.sort((p, q) => p - q);
      let lo = vert(0, 1, x0, tone), hi = vert(3, 2, x0, tone);
      for (let j = 1; j < st.length; j++) {
        if (st[j] - st[j - 1] < 0.01 && j < st.length - 1) { st[j] = st[j - 1]; continue; }
        const l2 = vert(0, 1, st[j], tone), h2 = vert(3, 2, st[j], tone);
        m.q(lo, l2, h2, hi); lo = l2; hi = h2;
      }
      x0 = x1;
    }
  }
  [m.col, m.surf, m.bay, m.style] = keep;
}

export function shortenStep(m: MeshBuf, e: Edge, c: number, y: number, half: number) {
  const f = m.f, idx = m.idx, stop = Math.max(0, m.ni - REACH), moved = new Set<number>();
  const along = (w: number) => (f[w] - e.a[0]) * e.tx + (f[w + 2] - e.a[1]) * e.tz - c;
  const out = (w: number) => (f[w] - e.a[0]) * e.nx + (f[w + 2] - e.a[1]) * e.nz;
  for (let i = m.ni - 3; i >= stop; i -= 3) {
    let ok = true, reach = 0;
    for (let j = 0; j < 3 && ok; j++) {
      const w = idx[i + j] * 10, s = Math.abs(along(w)), o = out(w);
      ok = f[w + 1] < y + 0.01 && s > half && s < half + 0.6 && o > -0.02 && o < 1.2;
      reach = Math.max(reach, o);
    }
    if (ok && reach > 0.5) for (let j = 0; j < 3; j++) moved.add(idx[i + j]);
  }
  for (const v of moved) {
    const w = v * 10, s = along(w), d = Math.sign(s) * half - s;
    f[w] += e.tx * d; f[w + 2] += e.tz * d;
  }
}
