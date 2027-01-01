import type { XZ } from '../../core/data.ts';
import { L } from './surfaces.ts';
import type { Terrain } from './terrain.ts';
import { clipHalf, miters } from './util.ts';

export interface MeshData { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array;   cell?: Uint8Array }

const lin = new Map<number, [number, number, number]>();
export function tintBytes(hex: number, k = 1): [number, number, number] {
  let c = lin.get(hex);
  if (!c) { const f = (v: number) => Math.pow(v / 255, 2.2); c = [f(hex >> 16), f((hex >> 8) & 255), f(hex & 255)]; lin.set(hex, c); }
  return [Math.min(255, c[0] * k * 128), Math.min(255, c[1] * k * 128), Math.min(255, c[2] * k * 128)];
}


export class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  layer = 0; bias = 0; c: [number, number, number] = [128, 128, 128];
  t: Terrain;
  tol = 0;
  snug = 0;
  slack = 0;
  floor?: (poly: number[][]) => number;
  flatOnly = false;
  exact = false;
  sink = 0;
  constructor(t: Terrain) { this.t = t; }
  get n() { return this.pos.length / 3; }

  use(layer: number, tint = 0xffffff, k = 1, bias = this.bias) { this.layer = layer; this.c = tintBytes(tint, k); this.bias = bias; return this; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z); this.nor.push(nx * 127, ny * 127, nz * 127); this.uv.push(u, w);
    this.col.push(this.c[0], this.c[1], this.c[2], this.layer * 8 + this.bias);
    return i;
  }
  gv(x: number, y: number, z: number, u = x, w = z) {
    if (this.t.flat) return this.v(x, y, z, 0, 1, 0, u, w);
    const n = this.t.normal(x, z);
    return this.v(x, y, z, n[0], n[1], n[2], u, w);
  }
  up(a: number, b: number, c: number) {
    const p = this.pos, ax = p[a * 3], az = p[a * 3 + 2];
    const cr = (p[b * 3] - ax) * (p[c * 3 + 2] - az) - (p[b * 3 + 2] - az) * (p[c * 3] - ax);
    if (Math.abs(cr) < 1e-7) return;
    if (cr < 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }

  drape(poly: number[][], flat?: boolean) {
    const t = this.t;
    if (poly.length < 3) return;
    if (t.flat || this.flatOnly || (flat ?? (!this.exact && this.planar(poly)))) return this.fan(poly);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const s = t.cell, i0 = Math.floor((x0 - t.x0) / s), i1 = Math.floor((x1 - t.x0) / s), j0 = Math.floor((z0 - t.z0) / s), j1 = Math.floor((z1 - t.z0) / s);
    for (let i = i0; i <= i1; i++) {
      const cx = t.x0 + i * s;
      let col = poly;
      if (i > i0) col = clipHalf(col, 1, 0, cx);
      if (i < i1) col = clipHalf(col, -1, 0, -(cx + s));
      if (col.length < 3) continue;
      for (let j = j0; j <= j1; j++) {
        const cz = t.z0 + j * s;
        let q = col;
        if (j > j0) q = clipHalf(q, 0, 1, cz);
        if (j < j1) q = clipHalf(q, 0, -1, -(cz + s));
        if (q.length < 3) continue;
        const d = cx + cz + s;
        this.fan(clipHalf(q, -1, -1, -d));
        this.fan(clipHalf(q, 1, 1, d));
      }
    }
  }
  planar(poly: number[][]) {
    const t = this.t, S = t.cell, A = poly[0];
    let x0 = A[0], x1 = A[0], z0 = A[1], z1 = A[1], d0 = 0, d1 = 0, lift = Infinity;
    for (let i = 0; i < poly.length; i++) {
      const u = (poly[i][0] - t.x0) / S, v = (poly[i][1] - t.z0) / S;
      if (!i) { x0 = x1 = u; z0 = z1 = v; d0 = d1 = u + v; }
      else { x0 = Math.min(x0, u); x1 = Math.max(x1, u); z0 = Math.min(z0, v); z1 = Math.max(z1, v); d0 = Math.min(d0, u + v); d1 = Math.max(d1, u + v); }
      lift = Math.min(lift, poly[i][4]);
    }
    if (Math.floor(x0) === Math.floor(x1) && Math.floor(z0) === Math.floor(z1) && Math.floor(d0) === Math.floor(d1)) return true;
    if (d1 - d0 > 16) return false;
    const snug = this.snug > 0 && this.bias >= 4 && lift < 0.06;
    let down = snug ? this.snug : Math.max(this.tol, lift - 0.002), up = snug ? this.snug : Math.max(this.tol * 2, 0.03);
    if (this.slack > 0) down = up = this.slack;
    else if (this.floor) down = Math.min(down, Math.max(0, lift - this.floor(poly)));
    const off = (x: number, y: number, z: number) => { const e = t.at(x, z) - y; return e > down || e < -up; };
    const H = poly.map((p) => t.at(p[0], p[1]));
    const edge = (i: number, j: number) => {
      const p = poly[i], q = poly[j], u0 = (p[0] - t.x0) / S, v0 = (p[1] - t.z0) / S, u1 = (q[0] - t.x0) / S, v1 = (q[1] - t.z0) / S;
      for (let axis = 0; axis < 3; axis++) {
        const m0 = axis === 0 ? u0 : axis === 1 ? v0 : u0 + v0, m1 = axis === 0 ? u1 : axis === 1 ? v1 : u1 + v1;
        for (let k = Math.floor(Math.min(m0, m1)) + 1, e = Math.max(m0, m1); k < e; k++) {
          const f = (k - m0) / (m1 - m0);
          if (off(p[0] + (q[0] - p[0]) * f, H[i] + (H[j] - H[i]) * f, p[1] + (q[1] - p[1]) * f)) return true;
        }
      }
      return false;
    };
    for (let i = 0; i < poly.length; i++) if (edge(i, (i + 1) % poly.length) || (i > 1 && i < poly.length - 1 && edge(0, i))) return false;
    for (let c = Math.ceil(x0); c <= x1; c++) for (let r = Math.ceil(z0); r <= z1; r++) {
      const x = t.x0 + c * S, z = t.z0 + r * S;
      for (let i = 1; i < poly.length - 1; i++) {
        const b = poly[i], d = poly[i + 1], bx = b[0] - A[0], bz = b[1] - A[1], cx = d[0] - A[0], cz = d[1] - A[1], den = bx * cz - bz * cx;
        if (Math.abs(den) < 1e-9) continue;
        const m = ((x - A[0]) * cz - (z - A[1]) * cx) / den, n = (bx * (z - A[1]) - bz * (x - A[0])) / den;
        if (m >= 0 && n >= 0 && m + n <= 1 && off(x, H[0] + (H[i] - H[0]) * m + (H[i + 1] - H[0]) * n, z)) return false;
      }
    }
    return true;
  }
  private fan(poly: number[][]) {
    if (poly.length < 3) return;
    const i0 = this.n;
    for (const p of poly) this.gv(p[0], this.t.at(p[0], p[1]) + p[4], p[1], p[2], p[3]);
    for (let i = 1; i < poly.length - 1; i++) this.up(i0, i0 + i, i0 + i + 1);
  }
  quad(a: XZ, b: XZ, c: XZ, d: XZ, lift: number) {
    this.drape([[a[0], a[1], a[0], a[1], lift], [b[0], b[1], b[0], b[1], lift], [c[0], c[1], c[0], c[1], lift], [d[0], d[1], d[0], d[1], lift]]);
  }

  face(a: number[], b: number[], c: number[], d: number[], uv?: number[]) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), q = uv ?? [0, 0, w, h];
    const i = this.v(a[0], a[1], a[2], nx, ny, nz, q[0], q[1]);
    this.v(b[0], b[1], b[2], nx, ny, nz, q[2], q[1]); this.v(c[0], c[1], c[2], nx, ny, nz, q[2], q[3]); this.v(d[0], d[1], d[2], nx, ny, nz, q[0], q[3]);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  faceTo(a: number[], b: number[], c: number[], d: number[], tx: number, ty: number, tz: number) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const dot = (uy * vz - uz * vy) * tx + (uz * vx - ux * vz) * ty + (ux * vy - uy * vx) * tz;
    if (dot >= 0) this.face(a, b, c, d); else this.face(b, a, d, c);
  }

  ox = 0; oy = 0; oz = 0; cs = 1; sn = 0;
  frame(x: number, y: number, z: number, yaw: number) { this.ox = x; this.oy = y; this.oz = z; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); return this; }
  P(x: number, y: number, z: number) { return [this.ox + x * this.cs + z * this.sn, this.oy + y, this.oz - x * this.sn + z * this.cs]; }
  box(x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, f = y + h, P = (i: number, j: number, k: number) => this.P(i, j, k);
    this.face(P(a, y, e), P(b, y, e), P(b, f, e), P(a, f, e));
    this.face(P(b, y, c), P(a, y, c), P(a, f, c), P(b, f, c));
    this.face(P(b, y, e), P(b, y, c), P(b, f, c), P(b, f, e));
    this.face(P(a, y, c), P(a, y, e), P(a, f, e), P(a, f, c));
    this.face(P(a, f, e), P(b, f, e), P(b, f, c), P(a, f, c));
    if (bottom) this.face(P(a, y, c), P(b, y, c), P(b, y, e), P(a, y, e));
  }
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 8, cap = true) {
    const i0 = this.n, sl = (r0 - r1) / h;
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
      const nx = ca * this.cs + sa * this.sn, nz = -ca * this.sn + sa * this.cs, l = Math.hypot(1, sl);
      const p = this.P(x + ca * r0, y, z + sa * r0), q = this.P(x + ca * r1, y + h, z + sa * r1);
      this.v(p[0], p[1], p[2], nx / l, sl / l, nz / l, k / seg * r0 * 6.28, 0);
      this.v(q[0], q[1], q[2], nx / l, sl / l, nz / l, k / seg * r0 * 6.28, h);
    }
    for (let k = 0; k < seg; k++) { const a = i0 + k * 2; this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    if (cap && r1 > 0.01) {
      const c = this.P(x, y + h, z), ci = this.v(c[0], c[1], c[2], 0, 1, 0, 0, 0);
      for (let k = 0; k <= seg; k++) { const an = (k / seg) * Math.PI * 2, p = this.P(x + Math.cos(an) * r1, y + h, z + Math.sin(an) * r1); this.v(p[0], p[1], p[2], 0, 1, 0, Math.cos(an) * r1, Math.sin(an) * r1); }
      for (let k = 0; k < seg; k++) this.idx.push(ci, ci + 2 + k, ci + 1 + k);
    }
  }
  tube(a: number[], b: number[], r: number, seg = 6, r1 = r) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz); if (l < 1e-6) return;
    dx /= l; dy /= l; dz /= l;
    let ux = -dz, uy = 0, uz = dx;
    if (Math.abs(dy) > 0.9) { ux = 1; uy = 0; uz = 0; }
    let ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const i0 = this.n;
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
      this.v(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, 0, 0);
      this.v(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, 1, 1);
    }
    for (let k = 0; k < seg; k++) { const i = i0 + k * 2; this.idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
  }
  rod(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, seg = 6) { this.tube(this.P(x0, y0, z0), this.P(x1, y1, z1), r, seg); }
  solid(tint: number) { return this.use(L.solid, tint, 1, 0); }
  metal(tint: number) { return this.use(L.metal, tint, 1, 0); }

  data(): MeshData | null {
    if (!this.idx.length) return null;
    return { pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), uv: new Float32Array(this.uv), col: new Uint8Array(this.col), idx: new Uint32Array(this.idx) };
  }
}

export interface Rib { p: XZ[]; m: XZ[]; s: number[] }
export function rib(p: XZ[], s: number[]): Rib { return { p, s, m: miters(p) }; }
export const rp = (r: Rib, i: number, o: number): XZ => [r.p[i][0] + r.m[i][0] * o, r.p[i][1] + r.m[i][1] * o];
