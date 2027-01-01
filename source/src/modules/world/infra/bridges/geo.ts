import type { XZ } from '../../../../core/data.ts';
import type { Mesh } from '../../mesh.ts';
import { clamp, miters, type Line } from '../../util.ts';
import { capOf, type Kit, type V } from '../kit.ts';

export class Axis {
  line: Line; len: number; m: XZ[]; straight: boolean;
  constructor(line: Line) {
    this.line = line; this.len = line.len; this.m = miters(line.p);
    const a = line.p[0], b = line.p[line.p.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    this.straight = line.p.every((p) => Math.abs(((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / l) < 0.15);
  }
  at(s: number): [number, number, number, number] {
    const c = clamp(s, 0, this.len), [x, z, dx, dz] = this.line.at(c);
    return [x + dx * (s - c), z + dz * (s - c), dx, dz];
  }
  side(s: number): XZ {
    const L = this.line;
    if (this.straight || s <= 0 || s >= this.len) { const [, , dx, dz] = this.at(s); return [-dz, dx]; }
    const i = L.seg(s), u = (s - L.s[i]) / (L.s[i + 1] - L.s[i] || 1), a = this.m[i], b = this.m[i + 1];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  xz(s: number, o = 0): XZ { const [x, z] = this.at(s), m = this.side(s); return [x + m[0] * o, z + m[1] * o]; }
  P(s: number, o: number, y: number): V { const [x, z] = this.at(s), m = this.side(s); return [x + m[0] * o, y, z + m[1] * o]; }
  so(x: number, z: number): [number, number] {
    const [s, , o] = this.line.project(x, z);
    if (s > 1e-6 && s < this.len - 1e-6) return [s, o];
    const [px, pz, dx, dz] = this.line.at(s);
    return [s + (x - px) * dx + (z - pz) * dz, -(x - px) * dz + (z - pz) * dx];
  }
  stations(a: number, b: number, step: number): number[] {
    if (b - a < 1e-4) return [a];
    const cuts = [a];
    if (!this.straight) for (const s of this.line.s) if (s > a + 0.2 && s < b - 0.2) cuts.push(s);
    cuts.push(b);
    const out = [a];
    for (let i = 0; i < cuts.length - 1; i++) {
      const l = cuts[i + 1] - cuts[i], n = Math.max(1, Math.ceil(l / step - 1e-6));
      for (let k = 1; k <= n; k++) out.push(cuts[i] + (l * k) / n);
    }
    return out;
  }
}

export interface Fin { id: string; tint?: number; k?: number; wear?: number }
export const fin = (id: string, tint = 0xffffff, k = 1, wear = 0.3): Fin => ({ id, tint, k, wear });
export const dim = (f: Fin, k: number, wear?: number): Fin => ({ ...f, k: (f.k ?? 1) * k, wear: wear ?? f.wear });

export function apply(k: Kit, f: Fin, mul = 1) { return k.paint(f.id, f.tint ?? 0xffffff, (f.k ?? 1) * mul, f.wear ?? 0.3); }

export function bake(m: Mesh, from: number, f: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => V) {
  for (let i = from; i < m.n; i++) {
    const k = f(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2], m.nor[i * 3] / 127, m.nor[i * 3 + 1] / 127, m.nor[i * 3 + 2] / 127);
    for (let c = 0; c < 3; c++) m.col[i * 4 + c] = Math.min(255, m.col[i * 4 + c] * k[c]);
  }
}

export function grid(k: Kit, cols: number, rows: number, n: V, at: (i: number, j: number) => [V, V]) {
  if (cols < 1 || rows < 1) return;
  const tl = Math.hypot(n[0], n[2]) || 1, nx = n[0] / tl, nz = n[2] / tl, c = k.c, i0 = k.n;
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const [q, m] = at(i, j), id = k.v(q[0], q[1], q[2], nx, 0, nz, q[0] * nz - q[2] * nx, q[1]) * 4;
    k.col[id] = Math.min(255, c[0] * m[0]); k.col[id + 1] = Math.min(255, c[1] * m[1]); k.col[id + 2] = Math.min(255, c[2] * m[2]);
  }
  const P = (v: number) => [k.pos[v * 3], k.pos[v * 3 + 1], k.pos[v * 3 + 2]];
  const A = P(i0), B = P(i0 + cols * (rows + 1)), C = P(i0 + rows);
  const ux = B[0] - A[0], uz = B[2] - A[2], vy = C[1] - A[1];
  const flip = -uz * vy * nx + ux * vy * nz < 0;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = i0 + i * (rows + 1) + j, b = a + rows + 1;
    if (flip) k.idx.push(a, b + 1, b, a, a + 1, b + 1); else k.idx.push(a, b, b + 1, a, b + 1, a + 1);
  }
}

export function quadK(k: Kit, p: V[], n: V, ks: number[]) {
  const ux = p[2][0] - p[0][0], uy = p[2][1] - p[0][1], uz = p[2][2] - p[0][2], vx = p[3][0] - p[1][0], vy = p[3][1] - p[1][1], vz = p[3][2] - p[1][2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-10) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const flat = Math.abs(ny) > 0.8, tl = Math.hypot(nx, nz) || 1;
  const tx = flat ? 1 : nz / tl, tz = flat ? 0 : -nx / tl;
  const sx = flat ? 0 : ny * tz, sy = flat ? 0 : nz * tx - nx * tz, sz = flat ? -1 : -ny * tx;
  const c = k.c, i0 = k.n;
  for (let i = 0; i < 4; i++) {
    const q = p[i];
    k.v(q[0], q[1], q[2], nx, ny, nz, q[0] * tx + q[2] * tz, q[0] * sx + q[1] * sy + q[2] * sz);
    const o = (i0 + i) * 4;
    k.col[o] = Math.min(255, c[0] * ks[i]); k.col[o + 1] = Math.min(255, c[1] * ks[i]); k.col[o + 2] = Math.min(255, c[2] * ks[i]);
  }
  if (flip) k.idx.push(i0, i0 + 3, i0 + 2, i0, i0 + 2, i0 + 1); else k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

export const UP: V = [0, 1, 0], DOWN: V = [0, -1, 0];

export class Draft {
  A: Axis; k: Kit; fine: boolean; far: boolean;
  used: Map<Kit, number> | null = null;
  constructor(A: Axis, k: Kit) { this.A = A; this.k = k; this.fine = true; this.far = false; }
  on(k: Kit, f?: Fin, mul = 1) { this.k = k; if (f) apply(k, f, mul); return this; }
  use(f: Fin, mul = 1) { apply(this.k, f, mul); return this; }
  P(s: number, o: number, y: number): V { return this.A.P(s, o, y); }
  out(s: number, d: number): V { const m = this.A.side(s); return [m[0] * d, 0, m[1] * d]; }
  fwd(s: number, d = 1): V { const a = this.A.at(s); return [a[2] * d, 0, a[3] * d]; }

  loft(ss: number[], sec: (s: number) => number[][] , y: (s: number, o: number) => number, o: { open?: boolean; caps?: boolean; at?: (s: number, o: number) => number } = {}) {
    if (ss.length < 2) return;
    const k = this.k, base = k.c.slice();
    let first = sec(ss[0]);
    let turn = 0;
    for (let i = 0; i < first.length; i++) { const p = first[i], q = first[(i + 1) % first.length]; turn += p[0] * q[1] - q[0] * p[1]; }
    const rev = !o.open && turn < 0, n = first.length, E = o.open ? n - 1 : n;
    const fix = (r: number[][]) => (rev ? [...r].reverse() : r);
    first = fix(first);
    const around = [0];
    for (let i = 0; i < E; i++) { const p = first[i], q = first[(i + 1) % n]; around.push(around[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
    let prev = -1;
    const rows: V[][] = [];
    for (let j = 0; j < ss.length; j++) {
      const r = j ? fix(sec(ss[j])) : first;
      const W = r.map((q) => { const s = o.at ? o.at(ss[j], q[0]) : ss[j]; return this.A.P(s, q[0], y(ss[j], q[0]) + q[1]); });
      if (j === 0 || j === ss.length - 1) rows.push(W);
      const [mx, mz] = this.A.side(ss[j]), ml = Math.hypot(mx, mz) || 1;
      const i0 = k.n;
      for (let i = 0; i < E; i++) {
        const p = r[i], q = r[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
        const h = dy / l, v = -dx / l;
        for (let e = 0; e < 2; e++) {
          const t = e ? q : p, w = W[e ? (i + 1) % n : i], sh = t[2] ?? 1;
          const id = k.v(w[0], w[1], w[2], (mx / ml) * h, v, (mz / ml) * h, ss[j], around[i + e]);
          k.col[id * 4] = Math.min(255, base[0] * sh); k.col[id * 4 + 1] = Math.min(255, base[1] * sh); k.col[id * 4 + 2] = Math.min(255, base[2] * sh);
        }
      }
      if (prev >= 0) for (let i = 0; i < E; i++) { const a = prev + i * 2, b = i0 + i * 2; k.idx.push(a, b + 1, a + 1, a, b, b + 1); }
      prev = i0;
    }
    if (o.caps && !o.open) for (const e of [0, 1]) {
      const s = ss[e ? ss.length - 1 : 0], r = fix(sec(s)), nrm = this.fwd(s, e ? 1 : -1), i0 = k.n;
      r.forEach((q, i) => { const w = rows[e][i]; k.v(w[0], w[1], w[2], nrm[0], 0, nrm[2], q[0], q[1]); });
      for (const [a, b, c] of capOf(r)) if (e) k.idx.push(i0 + a, i0 + c, i0 + b); else k.idx.push(i0 + a, i0 + b, i0 + c);
    }
  }
  run(ss: number[], sec: number[][], y: (s: number) => number, caps = !this.far) { this.loft(ss, () => sec, y, { caps }); }

  box(s: number, o: number, y0: number, y1: number, l: number, w: number, r = 0, bottom = true) {
    if (y1 - y0 < 1e-4) return;
    const a = this.A.at(s);
    this.k.block(this.P(s, o, (y0 + y1) / 2), [-a[3], 0, a[2]], UP, this.fwd(s), w / 2, (y1 - y0) / 2, l / 2, this.fine ? r : 0, bottom);
  }
  bar(a: V, b: V, w: number, h = w, r = 0) { this.k.strut(a, b, w, h, this.fine ? r : 0); }
  rod(a: V, b: V, r: number, seg = 6) { this.k.tube(a, b, r, seg); }
  post(s: number, o: number, y0: number, y1: number, r: number, seg = 8) { this.k.tube(this.P(s, o, y0), this.P(s, o, y1), r, seg); }

  bolt(p: V, n: V, r = 0.018) {
    const k = this.k, ax = Math.abs(n[1]) > 0.9 ? [r, 0, 0] : [(n[2] / (Math.hypot(n[0], n[2]) || 1)) * r, 0, (-n[0] / (Math.hypot(n[0], n[2]) || 1)) * r];
    const ay = [(n[1] * ax[2] - n[2] * ax[1]), (n[2] * ax[0] - n[0] * ax[2]), (n[0] * ax[1] - n[1] * ax[0])];
    const c = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [p[0] + ax[0] * i + ay[0] * j, p[1] + ax[1] * i + ay[1] * j, p[2] + ax[2] * i + ay[2] * j]);
    const tip = [p[0] + n[0] * r * 0.9, p[1] + n[1] * r * 0.9, p[2] + n[2] * r * 0.9];
    for (let i = 0; i < 4; i++) k.tri(c[i], c[(i + 1) % 4], tip, n);
  }
  rivet(p: V, n: V, r = 0.02) {
    const k = this.k, l = Math.hypot(n[0], n[2]);
    const ax = l < 0.3 ? [1, 0, 0] : [n[2] / l, 0, -n[0] / l], ay = [n[1] * ax[2] - n[2] * ax[1], n[2] * ax[0] - n[0] * ax[2], n[0] * ax[1] - n[1] * ax[0]];
    const c = k.c, i0 = k.n;
    const add = (u: number, v: number, h: number, m: number) => {
      const dx = ax[0] * u + ay[0] * v, dy = ax[1] * u + ay[1] * v, dz = ax[2] * u + ay[2] * v, q = Math.hypot(dx + n[0] * 0.7, dy + n[1] * 0.7, dz + n[2] * 0.7), lift = m > 1.3 ? 8 : 0;
      const id = k.v(p[0] + dx * r + n[0] * h, p[1] + dy * r + n[1] * h, p[2] + dz * r + n[2] * h, (dx + n[0] * 0.7) / q, (dy + n[1] * 0.7) / q, (dz + n[2] * 0.7) / q, p[0] + p[2] + u * r, p[1] + v * r) * 4;
      for (let e = 0; e < 3; e++) k.col[id + e] = Math.min(255, c[e] * m + lift);
    };
    add(0, 0, r * 0.8, 1.6); add(0, -1.15, 0, 0.5); add(1, 0.6, 0, 1); add(-1, 0.6, 0, 1);
    k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3, i0, i0 + 3, i0 + 1);
  }
}

export function rect(o0: number, o1: number, h0: number, h1: number, c = 0, lo = 1, hi = 1): number[][] {
  const a = Math.min(o0, o1), b = Math.max(o0, o1);
  c = Math.min(c, (b - a) / 3, (h1 - h0) / 3);
  if (c <= 0) return [[a, h0, lo], [b, h0, lo], [b, h1, hi], [a, h1, hi]];
  return [[a + c, h0, lo], [b - c, h0, lo], [b, h0 + c, lo], [b, h1 - c, hi], [b - c, h1, hi], [a + c, h1, hi], [a, h1 - c, hi], [a, h0 + c, lo]];
}

export function ibeam(o: number, w: number, h0: number, h1: number, tf = 0.03, tw = 0.02, simple = false): number[][] {
  const a = w / 2, t = Math.max(tw / 2, 0.008);
  if (simple) return rect(o - a * 0.7, o + a * 0.7, h0, h1);
  return [[o - a, h0, 0.95], [o + a, h0, 0.95], [o + a, h0 + tf, 1], [o + t, h0 + tf, 0.72], [o + t, h1 - tf, 0.62], [o + a, h1 - tf, 0.9], [o + a, h1, 0.9],
    [o - a, h1, 0.9], [o - a, h1 - tf, 0.9], [o - t, h1 - tf, 0.62], [o - t, h0 + tf, 0.72], [o - a, h0 + tf, 1]];
}

export const sided = (d: number, base: number, sec: number[][]) => sec.map((q) => [d * (base + q[0]), q[1], q[2] ?? 1]);

export class Frame {
  x: number; z: number; ax: number; az: number;
  constructor(x: number, z: number, ax: number, az: number) { const l = Math.hypot(ax, az) || 1; this.x = x; this.z = z; this.ax = ax / l; this.az = az / l; }
  static between(a: XZ, b: XZ) { return new Frame(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
  P(u: number, y: number, w = 0): V { return [this.x + this.ax * u - this.az * w, y, this.z + this.az * u + this.ax * w]; }
  xz(u: number, w = 0): XZ { return [this.x + this.ax * u - this.az * w, this.z + this.az * u + this.ax * w]; }
  get U(): V { return [this.ax, 0, this.az]; }
  get W(): V { return [-this.az, 0, this.ax]; }
  dir(k: number): V { return [-this.az * k, 0, this.ax * k]; }
  box(k: Kit, u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, r = 0, bottom = true) {
    if (y1 - y0 < 1e-4 || Math.abs(u1 - u0) < 1e-4 || Math.abs(w1 - w0) < 1e-4) return;
    k.block(this.P((u0 + u1) / 2, (y0 + y1) / 2, (w0 + w1) / 2), this.U, UP, this.W, Math.abs(u1 - u0) / 2, (y1 - y0) / 2, Math.abs(w1 - w0) / 2, r, bottom);
  }
  prism(k: Kit, el: number[][], w0: number, w1: number, back = true) {
    const n = el.length, tris = capOf(el);
    let turn = 0;
    for (let i = 0; i < n; i++) { const p = el[i], q = el[(i + 1) % n]; turn += p[0] * q[1] - q[0] * p[1]; }
    const g = turn < 0 ? -1 : 1, f = w1 > w0 ? 1 : -1;
    for (const side of back ? [0, 1] : [1]) {
      const w = side ? w1 : w0, N = this.dir(side ? f : -f);
      for (const t of tris) k.tri(this.P(el[t[0]][0], el[t[0]][1], w), this.P(el[t[1]][0], el[t[1]][1], w), this.P(el[t[2]][0], el[t[2]][1], w), N);
    }
    for (let i = 0; i < n; i++) {
      const p = el[i], q = el[(i + 1) % n], du = (q[1] - p[1]) * g, dy = -(q[0] - p[0]) * g;
      k.faceTo(this.P(p[0], p[1], w0), this.P(q[0], q[1], w0), this.P(q[0], q[1], w1), this.P(p[0], p[1], w1), this.ax * du, dy, this.az * du);
    }
  }
}
