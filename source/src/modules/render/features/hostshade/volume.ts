import type { Bounds, Polygon } from '../../../../core/data.ts';
import { boundsOf } from '../../../../core/geo.ts';

export interface Block { poly: Polygon; lo: number; hi: number }

export class Columns {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number;
  readonly lo: Float32Array; readonly hi: Float32Array;
  bottom = Infinity; top = -Infinity;

  constructor(blocks: Block[], also?: Bounds, most = 160) {
    const ok = blocks.filter((b) => b.poly?.[0]?.length > 2 && b.hi > b.lo);
    const B = boundsOf([...ok.flatMap((b) => b.poly[0]), ...(also ? [[also.minX, also.minZ], [also.maxX, also.maxZ]] as [number, number][] : [])]);
    if (!(B.maxX >= B.minX)) Object.assign(B, { minX: 0, minZ: 0, maxX: 1, maxZ: 1 });
    this.cell = Math.max(0.5, Math.max(B.maxX - B.minX, B.maxZ - B.minZ) / most);
    this.x0 = B.minX - 4 * this.cell; this.z0 = B.minZ - 4 * this.cell;
    this.nx = Math.ceil((B.maxX - this.x0) / this.cell) + 4; this.nz = Math.ceil((B.maxZ - this.z0) / this.cell) + 4;
    this.lo = new Float32Array(this.nx * this.nz).fill(Infinity); this.hi = new Float32Array(this.nx * this.nz).fill(-Infinity);
    for (const b of ok) this.fill(b);
  }

  get empty() { return this.top < this.bottom; }

  cover(W: Float32Array, a: number, b: number, c: number) {
    const ax = W[a], az = W[a + 2], bx = W[b], bz = W[b + 2], cx = W[c], cz = W[c + 2];
    const lo = Math.min(W[a + 1], W[b + 1], W[c + 1]) - 0.3, hi = Math.max(W[a + 1], W[b + 1], W[c + 1]) + 0.3;
    const i0 = Math.floor(Math.min(ax, bx, cx)), i1 = Math.floor(Math.max(ax, bx, cx)), j0 = Math.floor(Math.min(az, bz, cz)), j1 = Math.floor(Math.max(az, bz, cz));
    if (i1 < 1 || j1 < 1 || i0 >= this.nx - 1 || j0 >= this.nz - 1) return;
    this.edge(ax, az, bx, bz, lo, hi); this.edge(bx, bz, cx, cz, lo, hi); this.edge(cx, cz, ax, az, lo, hi);
    const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    if (Math.abs(area) < 1) return;
    const s = area > 0 ? 1 : -1, J1 = Math.min(j1, this.nz - 2), I1 = Math.min(i1, this.nx - 2);
    for (let j = Math.max(1, j0); j <= J1; j++) for (let i = Math.max(1, i0); i <= I1; i++) {
      const x = i + 0.5, z = j + 0.5;
      if (s * ((bx - ax) * (z - az) - (bz - az) * (x - ax)) >= 0 && s * ((cx - bx) * (z - bz) - (cz - bz) * (x - bx)) >= 0 && s * ((ax - cx) * (z - cz) - (az - cz) * (x - cx)) >= 0) this.mark(j * this.nx + i, lo, hi);
    }
  }

  block(x0: number, z0: number, x1: number, z1: number, lo: number, hi: number) {
    for (let j = Math.max(1, Math.floor(z0)); j <= Math.min(this.nz - 2, Math.floor(z1)); j++) for (let i = Math.max(1, Math.floor(x0)); i <= Math.min(this.nx - 2, Math.floor(x1)); i++) this.mark(j * this.nx + i, lo, hi);
  }

  private edge(x: number, z: number, x1: number, z1: number, lo: number, hi: number) {
    const n = Math.min(400, Math.ceil(Math.max(Math.abs(x1 - x), Math.abs(z1 - z)) * 1.5));
    for (let s = 1; s < n; s++) {
      const f = s / n, u = x + (x1 - x) * f, w = z + (z1 - z) * f;
      if (u >= 1 && w >= 1 && u < this.nx - 1 && w < this.nz - 1) this.mark((w | 0) * this.nx + (u | 0), lo, hi);
    }
  }

  mark(k: number, lo: number, hi: number) {
    if (lo < this.lo[k]) { this.lo[k] = lo; if (lo < this.bottom) this.bottom = lo; }
    if (hi > this.hi[k]) { this.hi[k] = hi; if (hi > this.top) this.top = hi; }
  }

  grown(r: number) {
    const out = Object.assign(Object.create(Columns.prototype) as Columns, this, { lo: this.lo.slice(), hi: this.hi.slice() });
    out.grow(r);
    return out;
  }

  private grow(r: number) {
    const { nx, nz, lo, hi } = this;
    for (const [step, len, lines, across] of [[1, nx, nz, nx], [nx, nz, nx, 1]]) {
      const L = lo.slice(), H = hi.slice();
      for (let q = 0; q < lines; q++) for (let i = 1; i < len - 1; i++) {
        const k = q * across + i * step;
        for (let d = Math.max(0, i - r); d <= Math.min(len - 1, i + r); d++) {
          const m = q * across + d * step;
          if (L[m] < lo[k]) lo[k] = L[m];
          if (H[m] > hi[k]) hi[k] = H[m];
        }
      }
    }
  }

  private put(i: number, j: number, lo: number, hi: number) {
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return;
    const k = j * this.nx + i;
    if (lo < this.lo[k]) this.lo[k] = lo;
    if (hi > this.hi[k]) this.hi[k] = hi;
  }

  private fill({ poly, lo, hi }: Block) {
    const { x0, z0, cell } = this, B = boundsOf(poly[0]), xs: number[] = [];
    this.bottom = Math.min(this.bottom, lo); this.top = Math.max(this.top, hi);
    for (let j = Math.floor((B.minZ - z0) / cell); j <= Math.floor((B.maxZ - z0) / cell); j++) {
      const z = z0 + (j + 0.5) * cell;
      xs.length = 0;
      for (const r of poly) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const p = r[a], q = r[b];
        if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + ((z - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
      }
      xs.sort((m, n) => m - n);
      for (let e = 0; e + 1 < xs.length; e += 2) {
        for (let i = Math.ceil((xs[e] - x0) / cell - 0.5); x0 + (i + 0.5) * cell <= xs[e + 1]; i++) this.put(i, j, lo, hi);
      }
    }
    for (const r of poly) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const p = r[a], q = r[b], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (cell / 2)) || 1;
      for (let s = 0; s <= n; s++) this.put(Math.floor((p[0] + ((q[0] - p[0]) * s) / n - x0) / cell), Math.floor((p[1] + ((q[1] - p[1]) * s) / n - z0) / cell), lo, hi);
    }
  }
}

export interface Exits { u: number[]; v: number[]; w: number[]; u0: number; v0: number; size: number; n: number; depth: Float32Array }
export const NONE = -1e6;

const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return a.map((c) => c / l); };

export function exitsOf(C: Columns, w: number[], n = 256): Exits {
  const u = unit(Math.abs(w[1]) > 0.999 ? [1, 0, 0] : cross(w, [0, 1, 0])), v = cross(u, w);
  const x1 = C.x0 + C.nx * C.cell, z1 = C.z0 + C.nz * C.cell;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const x of [C.x0, x1]) for (const z of [C.z0, z1]) for (const y of [C.bottom, C.top]) {
    const a = u[0] * x + u[1] * y + u[2] * z, b = v[0] * x + v[1] * y + v[2] * z;
    u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b);
  }
  const size = (Math.max(u1 - u0, v1 - v0) * n) / (n - 8);
  const E = { u, v, w, u0: u0 - (4 * size) / n, v0: v0 - (4 * size) / n, size, n, depth: new Float32Array(n * n).fill(NONE) };
  for (let j = 1; j < C.nz - 1; j++) splat(C, E, j);
  E.depth = widen(E.depth, n);
  return E;
}

function splat(C: Columns, { u, v, w, u0, v0, size, n, depth }: Exits, j: number) {
  const k = n / size, { lo: L, hi: H, nx, cell } = C;
  const h = Math.hypot(w[0], w[2]) || 1e-6, fall = Math.max(1e-3, -w[1]);
  const r = (cell / 2) * ((Math.abs(w[0]) + Math.abs(w[2])) / h || 1), spread = r * fall;
  const di = w[0] > 0 ? 1 : -1, dj = (w[2] > 0 ? 1 : -1) * nx, z = C.z0 + (j + 0.5) * cell;
  for (let i = 1; i < nx - 1; i++) {
    const c = j * nx + i, lo = L[c];
    let hi = H[c];
    if (hi < lo) continue;
    const p = c + di, q = c + dj, o = q + di;
    if (L[p] <= lo && L[q] <= lo && L[o] <= lo && H[p] >= hi && H[q] >= hi && H[o] >= hi) hi = lo;
    const x = C.x0 + (i + 0.5) * cell, uc = u[0] * x + u[2] * z, flat = w[0] * x + w[2] * z, vc = v[0] * x + v[2] * z;
    const i0 = Math.max(0, Math.floor((uc - r - u0) * k)), i1 = Math.min(n - 1, Math.floor((uc + r - u0) * k));
    const j0 = Math.max(0, Math.floor((vc + v[1] * lo - spread - v0) * k)), j1 = Math.min(n - 1, Math.floor((vc + v[1] * hi + spread - v0) * k));
    const corner = r * fall + lo * h;
    for (let b = j0; b <= j1; b++) {

      const low = v0 + b / k - vc, at = Math.max(low, Math.min(low + 1 / k, corner)), y = (at - r * fall) / h;
      const d = y >= lo ? flat + r * h - Math.min(y, hi) * fall : flat + Math.max(-r, (at - lo * h) / fall) * h - lo * fall;
      for (let a = b * n + i0, e = b * n + i1; a <= e; a++) if (d > depth[a]) depth[a] = d;
    }
  }
}

function widen(A: Float32Array, n: number) {
  const B = new Float32Array(n * n).fill(NONE), D = new Float32Array(n * n).fill(NONE);
  for (let i = 1; i < n * n - 1; i++) B[i] = Math.max(A[i - 1], A[i], A[i + 1]);
  for (let i = n; i < n * (n - 1); i++) D[i] = Math.max(B[i - n], B[i], B[i + n]);
  return D;
}
