import { SURF, at, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const glow = (c: number): Surf => ({ c, s: SURF.lamp });
export const tone = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });

export class Pen {
  readonly m: MeshBuf; readonly e: Edge; readonly y: number; readonly lod: number;
  readonly near: boolean; readonly far: boolean; readonly col: boolean;
  readonly floor: (s: number) => number;
  constructor(m: MeshBuf, e: Edge, y: number, lod: number, col: boolean, floor: (s: number) => number) {
    this.m = m; this.e = e; this.y = y; this.lod = lod; this.col = col; this.floor = floor;
    this.near = lod === 0 && !col; this.far = lod >= 2;
  }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, this.y + y, o); }
  ground(s: number) { return this.floor(s); }
  slab(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
    if (this.col) return;
    const [x, , z] = this.p((s0 + s1) / 2, 0, (o0 + o1) / 2);
    this.m.paint(f).box(x, this.y + y0, z, Math.abs(s1 - s0), y1 - y0, Math.abs(o1 - o0), this.e.tx, this.e.tz, open);
  }
  solid(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.col) return;
    const [x, , z] = this.p((s0 + s1) / 2, 0, (o0 + o1) / 2);
    this.m.box(x, this.y + y0, z, Math.abs(s1 - s0), y1 - y0, Math.abs(o1 - o0), this.e.tx, this.e.tz, 1);
  }
  face(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (this.col) return;
    this.m.paint(f).wall(this.e, s0, s1, this.y + y0, this.y + y1, s0, y0, o || 1e-4);
  }
  poly(f: Surf, pts: [number, number][], o: number) {
    if (this.col) return;
    this.m.paint(f).faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz);
  }
  quad(f: Surf, pts: P3[], d: P3) {
    if (this.col) return;
    const e = this.e;
    this.m.paint(f).faceTo(pts.map(([s, y, o]) => this.p(s, y, o)), e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]);
  }
  beam(f: Surf, a: P3, b: P3, w: number) { if (!this.col) this.m.paint(f).beam(this.p(...a), this.p(...b), w); }
  cyl(f: Surf, s: number, o: number, y0: number, y1: number, r: number, r1 = r, n = 10, top = true) {
    if (this.col) return;
    const [x, , z] = this.p(s, 0, o);
    this.m.paint(f).cyl(x, this.y + y0, z, r, r1, y1 - y0, this.near ? n : Math.min(n, 6), top);
  }
  disc(f: Surf, s: number, y: number, r: number, o: number, n = 20) {
    const k = this.near ? n : Math.min(n, 10);
    this.poly(f, Array.from({ length: k }, (_, i): [number, number] => [s + r * Math.cos((i / k) * 6.2832), y + r * Math.sin((i / k) * 6.2832)]), o);
  }
  flat(f: Surf, s0: number, s1: number, o0: number, o1: number, y: number, dir = 1) {
    this.quad(f, [[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], [0, dir, 0]);
  }
  side(f: Surf, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    this.quad(f, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], [dir, 0, 0]);
  }
  relief(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (this.col) return;
    this.face(f, s0, s1, y0, y1, o1);
    this.side(f, s0, y0, y1, o0, o1, -1); this.side(f, s1, y0, y1, o0, o1, 1);
    this.flat(f, s0, s1, o0, o1, y1); this.flat(f, s0, s1, o0, o1, y0, -1);
  }
  tube(f: Surf, pts: P3[], r: number, n = 6) {
    if (this.col) return;
    const m = this.m.paint(f), W = pts.map((q) => this.p(...q)), start = m.nv;
    let u: P3 = [0, 0, 0];
    for (let i = 0; i < W.length; i++) {
      const A = W[Math.max(0, i - 1)], B = W[Math.min(W.length - 1, i + 1)];
      let t: P3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
      const l = Math.hypot(...t) || 1; t = [t[0] / l, t[1] / l, t[2] / l];
      if (i === 0) u = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
      u = [u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]];
      const lu = Math.hypot(...u) || 1; u = [u[0] / lu, u[1] / lu, u[2] / lu];
      const v: P3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * 6.2832, c = Math.cos(a), q = Math.sin(a);
        const x = u[0] * c + v[0] * q, y = u[1] * c + v[1] * q, z = u[2] * c + v[2] * q;
        m.v(W[i][0] + x * r, W[i][1] + y * r, W[i][2] + z * r, x, y, z, j * 0.1, i * 0.2);
      }
      if (i) for (let j = 0; j < n; j++) { const b = start + (i - 1) * (n + 1) + j; m.q(b, b + 1, b + n + 2, b + n + 1); }
    }
  }
  lathe(f: Surf, s: number, o: number, prof: [number, number][], n = 10) {
    if (this.col) return;
    const m = this.m.paint(f), [cx, , cz] = this.p(s, 0, o), start = m.nv, N = this.near ? n : Math.min(n, 6);
    prof.forEach(([r, y], i) => {
      const A = prof[Math.max(0, i - 1)], B = prof[Math.min(prof.length - 1, i + 1)];
      const dr = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dr, dy) || 1;
      for (let j = 0; j <= N; j++) {
        const a = (-j / N) * 6.2832, x = Math.cos(a), z = Math.sin(a);
        m.v(cx + x * r, this.y + y, cz + z * r, (x * dy) / l, -dr / l, (z * dy) / l, (j / N) * 6.28 * r, y);
      }
      if (i) for (let j = 0; j < N; j++) { const b = start + (i - 1) * (N + 1) + j; m.q(b, b + 1, b + N + 2, b + N + 1); }
    });
  }
  ext(f: Surf, pts: [number, number][], o0: number, o1: number, back = false) {
    if (this.col) return;
    this.poly(f, pts, o1);
    if (back) this.quad(f, pts.map(([s, y]): P3 => [s, y, o0]), [0, 0, -1]);
    const cs = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    pts.forEach(([s, y], i) => {
      const [t, v] = pts[(i + 1) % pts.length];
      this.quad(f, [[s, y, o0], [t, v, o0], [t, v, o1], [s, y, o1]], [(s + t) / 2 - cs, (y + v) / 2 - cy, 0]);
    });
  }
  cheek(f: Surf, pts: [number, number][], s0: number, s1: number) {
    if (this.col) return;
    this.quad(f, pts.map(([o, y]): P3 => [s0, y, o]), [-1, 0, 0]);
    this.quad(f, pts.map(([o, y]): P3 => [s1, y, o]), [1, 0, 0]);
    const co = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    pts.forEach(([o, y], i) => {
      const [p, v] = pts[(i + 1) % pts.length];
      this.quad(f, [[s0, y, o], [s1, y, o], [s1, v, p], [s0, v, p]], [0, (y + v) / 2 - cy, (o + p) / 2 - co]);
    });
  }
  soft(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, c = 0.03, open = 1) {
    if (this.col) return;
    if (!this.near) { this.slab(f, s0, s1, y0, y1, o0, o1, open); return; }
    const r: [number, number][] = [[s0 + c, o1], [s1 - c, o1], [s1, o1 - c], [s1, o0 + c], [s1 - c, o0], [s0 + c, o0], [s0, o0 + c], [s0, o1 - c]];
    const cs = (s0 + s1) / 2, co = (o0 + o1) / 2;
    r.forEach(([s, o], i) => {
      const [t, p] = r[(i + 1) % 8];
      this.quad(f, [[s, y0, o], [t, y0, p], [t, y1, p], [s, y1, o]], [(s + t) / 2 - cs, 0, (o + p) / 2 - co]);
    });
    if (!(open & 2)) this.quad(f, r.map(([s, o]): P3 => [s, y1, o]), [0, 1, 0]);
    if (!(open & 1)) this.quad(f, r.map(([s, o]): P3 => [s, y0, o]), [0, -1, 0]);
  }
}
