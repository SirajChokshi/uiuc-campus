import type { XZ } from '../../../core/data.ts';
import type { Extras } from '../build.ts';
import { SURF, at, edgeAB, pt2, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { triangulate, type Edge } from '../poly.ts';
import { Frame, lathe, poly, tube } from '../realism/roofwork-kit.ts';

export interface Ink extends Surf { fin?: number; gain?: number }

export const paint = (c: number, s: number = SURF.plain): Ink => ({ c, s });
export const backlit = (c: number, gain: number): Ink => ({ c, s: SURF.lamp, gain });
export const tone = (f: Ink, k: number): Ink => ({ ...f, c: shade(f.c, k) });

export interface Pass {
  m: MeshBuf; lod: number; col: boolean;
    first: number;
    close: boolean;
  ex: Extras; groundY(x: number, z: number): number;
}

export class Pen {
  readonly k: Pass; readonly m: MeshBuf; readonly e: Edge; readonly y: number;
  readonly near: boolean; readonly close: boolean; readonly far: boolean; readonly col: boolean;
  constructor(k: Pass, e: Edge, y: number) {
    this.k = k; this.m = k.m; this.e = e; this.y = y; this.col = k.col;
    this.near = k.lod === 0 && !k.col; this.close = this.near && k.close; this.far = k.lod >= 2;
  }
  sub(s: number, o: number, turn = 0, dy = 0) {
    const c = Math.cos(turn), n = Math.sin(turn), e = this.e;
    const tx = e.tx * c - e.nx * n, tz = e.tz * c - e.nz * n, a = pt2(e, s, o);
    return new Pen(this.k, edgeAB(a, [a[0] + tx, a[1] + tz]), this.y + dy);
  }
  ink(f: Ink) { return this.m.paint(f, f.fin ?? 0, f.gain ? -f.gain : 0); }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, this.y + y, o); }
  dir(d: P3): P3 { const e = this.e; return [e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]]; }
  ground(s: number, o: number) { const [x, z] = pt2(this.e, s, o); return this.k.groundY(x, z) - this.y; }
  frame(s: number, y: number, o: number, turn = 0, hi = false, m = this.m) {
    const [x, h, z] = this.p(s, y, o);
    return new Frame(m, x, h, z, this.e.tx, this.e.tz, hi).at(0, 0, 0, turn);
  }
  slab(f: Ink, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
    if (this.col) return;
    const [x, , z] = this.p((s0 + s1) / 2, 0, (o0 + o1) / 2);
    this.ink(f).box(x, this.y + y0, z, Math.abs(s1 - s0), y1 - y0, Math.abs(o1 - o0), this.e.tx, this.e.tz, open);
  }
  solid(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.col) return;
    const [x, , z] = this.p((s0 + s1) / 2, 0, (o0 + o1) / 2);
    this.m.box(x, this.y + y0, z, Math.abs(s1 - s0), y1 - y0, Math.abs(o1 - o0), this.e.tx, this.e.tz, 1);
  }
  face(f: Ink, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (this.col) return;
    this.ink(f).wall(this.e, s0, s1, this.y + y0, this.y + y1, s0, y0, o || 1e-4);
  }
  fade(f: Ink, s0: number, s1: number, y0: number, y1: number, o: number, lo: number, hi: number) {
    this.quad(f, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], [0, 0, 1], [lo, lo, hi, hi]);
  }
  poly(f: Ink, pts: XZ[], o: number) {
    if (this.col) return;
    this.ink(f).faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz);
  }
  shape(f: Ink, pts: XZ[], o0: number, o1: number, rim?: Ink) {
    if (this.col) return;
    const m = this.ink(f), e = this.e, first = m.nv, index = new Map<XZ, number>();
    for (const q of pts) { const [x, y, z] = this.p(q[0], q[1], o1); index.set(q, m.v(x, y, z, e.nx, 0, e.nz, q[0], q[1])); }
    for (const t of triangulate([pts])) {
      const [a, b, c] = t, up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
      m.tri(index.get(a) ?? first, index.get(up ? b : c) ?? first, index.get(up ? c : b) ?? first);
    }
    if (!rim || o1 - o0 < 1e-3) return;
    let area = 0;
    pts.forEach(([s, y], i) => { const [t, v] = pts[(i + 1) % pts.length]; area += s * v - t * y; });
    const k = area > 0 ? 1 : -1;
    pts.forEach(([s, y], i) => {
      const [t, v] = pts[(i + 1) % pts.length];
      this.quad(rim, [[s, y, o0], [t, v, o0], [t, v, o1], [s, y, o1]], [(v - y) * k, (s - t) * k, 0]);
    });
  }
  quad(f: Ink, pts: P3[], d: P3, k?: number[] | number) {
    if (this.col) return;
    poly(this.ink(f), pts.map(([s, y, o]) => this.p(s, y, o)), this.dir(d), k);
  }
  sheet(f: Ink, pts: P3[], d: P3, k?: number[] | number) {
    if (this.col) return;
    const v0 = this.m.nv, e = this.e;
    this.quad(f, pts, d, k);
    for (let i = v0 * 10; i < this.m.nv * 10; i += 10) {
      const dx = this.m.f[i] - e.a[0], dz = this.m.f[i + 2] - e.a[1];
      this.m.f[i + 6] = dx * e.tx + dz * e.tz;
      this.m.f[i + 7] = Math.abs(d[1]) > 0.5 ? dx * e.nx + dz * e.nz : this.m.f[i + 1] - this.y;
    }
  }
  beam(f: Ink, a: P3, b: P3, w: number) { if (!this.col) this.ink(f).beam(this.p(...a), this.p(...b), w); }
  cyl(f: Ink, s: number, o: number, y0: number, y1: number, r: number, r1 = r, n = 10, top = true) {
    if (this.col) return;
    const [x, , z] = this.p(s, 0, o);
    this.ink(f).cyl(x, this.y + y0, z, r, r1, y1 - y0, this.near ? n : Math.min(n, 6), top);
  }
  disc(f: Ink, s: number, y: number, r: number, o: number, n = 20) {
    const k = this.near ? n : Math.min(n, 10);
    this.poly(f, Array.from({ length: k }, (_, i): XZ => [s + r * Math.cos((i / k) * 6.2832), y + r * Math.sin((i / k) * 6.2832)]), o);
  }
  flat(f: Ink, s0: number, s1: number, o0: number, o1: number, y: number, dir = 1) {
    this.quad(f, [[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], [0, dir, 0]);
  }
  side(f: Ink, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    this.quad(f, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], [dir, 0, 0]);
  }
  relief(f: Ink, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (this.col) return;
    this.face(f, s0, s1, y0, y1, o1);
    this.side(f, s0, y0, y1, o0, o1, -1); this.side(f, s1, y0, y1, o0, o1, 1);
    this.flat(f, s0, s1, o0, o1, y1); this.flat(f, s0, s1, o0, o1, y0, -1);
  }
  band(f: Ink, s0: number, s1: number, y0: number, y1: number, o0: number, d: number) {
    if (this.col) return;
    const o1 = o0 + d, c = Math.min(d, (y1 - y0) / 2);
    this.face(f, s0, s1, y0 + c, y1, o1);
    this.quad(f, [[s0, y0, o0], [s1, y0, o0], [s1, y0 + c, o1], [s0, y0 + c, o1]], [0, -1, 1]);
    this.flat(f, s0, s1, o0, o1, y1);
    for (const [s, k] of [[s0, -1], [s1, 1]]) this.quad(f, [[s, y0, o0], [s, y0 + c, o1], [s, y1, o1], [s, y1, o0]], [k, 0, 0]);
  }
  tube(f: Ink, pts: P3[], r: number, n = 6) { if (!this.col) tube(this.ink(f), pts.map((q) => this.p(...q)), r, n); }
  lathe(f: Ink, s: number, o: number, prof: [number, number][], n = 10) {
    if (this.col) return;
    const [x, , z] = this.p(s, 0, o);
    lathe(this.ink(f), x, this.y, z, prof, this.near ? n : Math.min(n, 6));
  }
  cheek(f: Ink, pts: XZ[], s0: number, s1: number) {
    if (this.col) return;
    this.quad(f, pts.map(([o, y]): P3 => [s0, y, o]), [-1, 0, 0]);
    this.quad(f, pts.map(([o, y]): P3 => [s1, y, o]), [1, 0, 0]);
    const co = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
    pts.forEach(([o, y], i) => {
      const [p, v] = pts[(i + 1) % pts.length];
      this.quad(f, [[s0, y, o], [s1, y, o], [s1, v, p], [s0, v, p]], [0, (y + v) / 2 - cy, (o + p) / 2 - co]);
    });
  }
  text(t: string, s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, lines?: string[]) {
    if (!this.near) return;
    this.k.ex.signs.push({ text: t, p: this.p(s, y, o), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif: false, lit: false, ...(lines ? { lines } : {}) });
  }
}
