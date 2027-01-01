import type { Bounds, XZ } from '../../../core/data.ts';
import { triangulate } from '../areas.ts';
import { Grid, PolyIndex, area, bbox, clipHalf, dist, segX } from '../util.ts';

export const hits = (a: Bounds, b: Bounds, pad = 0) => a.minX <= b.maxX + pad && a.maxX >= b.minX - pad && a.minZ <= b.maxZ + pad && a.maxZ >= b.minZ - pad;
export const boxOf = (p: number[][]): Bounds => bbox(p as XZ[]);
export const signed = (p: number[][]) => area(p as XZ[]);

export function ringOf(r: unknown): XZ[] | null {
  if (!Array.isArray(r)) return null;
  const out: XZ[] = [];
  for (const q of r) {
    if (!isXZ(q)) return null;
    if (!out.length || dist(out[out.length - 1], q) > 0.01) out.push([q[0], q[1]]);
  }
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= 0.01) out.pop();
  return out.length >= 3 && Math.abs(area(out)) > 0.05 ? out : null;
}
export const isXZ = (q: unknown): q is XZ => Array.isArray(q) && q.length >= 2 && Number.isFinite(q[0]) && Number.isFinite(q[1]);

export function crosses(rings: XZ[][]) {
  type E = { a: XZ; c: XZ; r: number; i: number; n: number };
  const g = new Grid<E>(8);
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r], n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i], c = ring[(i + 1) % n], b = bbox([a, c]);
      for (const e of g.box(b.minX, b.minZ, b.maxX, b.maxZ)) {
        if (e.r === r && (Math.abs(e.i - i) === 1 || Math.abs(e.i - i) === n - 1)) continue;
        const x = segX(a, c, e.a, e.c);
        if (x && x[0] > 1e-6 && x[0] < 1 - 1e-6 && x[1] > 1e-6 && x[1] < 1 - 1e-6) return true;
      }
      g.addB({ a, c, r, i, n }, b);
    }
  }
  return false;
}

export class Shape {
  poly: XZ[][]; b: Bounds; private index: PolyIndex;
  constructor(poly: XZ[][]) { this.poly = poly; this.b = bbox(poly[0]); this.index = new PolyIndex(poly, this.b.minZ, this.b.maxZ); }
  has(x: number, z: number) { const b = this.b; return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && this.index.has(x, z); }
}

export function triangles(poly: XZ[][]): XZ[][] {
  const { pts, idx } = triangulate(poly), out: XZ[][] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]], a = area(t);
    if (Math.abs(a) > 1e-8) out.push(a < 0 ? t.reverse() : t);
  }
  return out;
}

export function convexParts(poly: XZ[][]): XZ[][] {
  const turn = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
  const key = (a: XZ, b: XZ) => `${a[0]},${a[1]},${b[0]},${b[1]}`;
  const parts = triangles(poly), alive = parts.map(() => true), owner = new Map<string, number>();
  const claim = (k: number) => parts[k].forEach((a, i, p) => owner.set(key(a, p[(i + 1) % p.length]), k));
  parts.forEach((_, k) => claim(k));
  for (let k = 0; k < parts.length; k++) {
    if (!alive[k]) continue;
    for (let i = 0; i < parts[k].length && parts[k].length < 12;) {
      const P = parts[k], n = P.length, a = P[i], b = P[(i + 1) % n], o = owner.get(key(b, a));
      if (o === undefined || o === k || !alive[o]) { i++; continue; }
      const Q = parts[o], j = Q.findIndex((q) => q[0] === b[0] && q[1] === b[1]);
      if (j < 0) { i++; continue; }
      const M: XZ[] = [];
      for (let m = 1; m <= n; m++) M.push(P[(i + m) % n]);
      for (let m = 2; m < Q.length; m++) M.push(Q[(j + m) % Q.length]);
      if (!M.every((v, m) => turn(v, M[(m + 1) % M.length], M[(m + 2) % M.length]) > -1e-9)) { i++; continue; }
      parts[k] = M; alive[o] = false; claim(k); i = 0;
    }
  }
  return parts.filter((_, k) => alive[k]);
}

export interface Cutter { b: Bounds; planes: [number, number, number][]; poly: XZ[] }
export function cutter(poly: XZ[]): Cutter {
  const planes: [number, number, number][] = [];
  poly.forEach((a, i) => {
    const c = poly[(i + 1) % poly.length], l = dist(a, c);
    if (l < 1e-9) return;
    const nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l;
    planes.push([nx, nz, nx * a[0] + nz * a[1]]);
  });
  return { b: bbox(poly), planes, poly };
}

export class Cutters {
  grid = new Grid<Cutter>(16);
  list: Cutter[] = [];
  add(poly: XZ[][]) { for (const p of convexParts(poly)) { const c = cutter(p); this.list.push(c); this.grid.addB(c, c.b); } }
  near(b: Bounds) { return this.grid.box(b.minX, b.minZ, b.maxX, b.maxZ).filter((c) => hits(c.b, b)); }
  less(p: number[][]): number[][][] {
    let parts = [p];
    for (const c of this.near(boxOf(p))) {
      const next: number[][][] = [];
      for (const q of parts) outside(c.planes, q, next);
      parts = next;
      if (!parts.length) break;
    }
    return parts;
  }
  clear(ax: number, az: number, bx: number, bz: number): [number, number][] {
    let out: [number, number][] = [[0, 1]];
    for (const c of this.near({ minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) })) {
      let t0 = 0, t1 = 1;
      for (const [nx, nz, k] of c.planes) {
        const d = nx * ax + nz * az - k, r = nx * (bx - ax) + nz * (bz - az);
        if (Math.abs(r) < 1e-12) { if (d < -1e-6) { t1 = -1; break; } } else if (r > 0) t0 = Math.max(t0, -d / r); else t1 = Math.min(t1, -d / r);
      }
      if (t1 > t0) out = out.flatMap(([a, b]): [number, number][] => ([[a, Math.min(b, t0)], [Math.max(a, t1), b]] as [number, number][]).filter(([m, n]) => n - m > 1e-6));
      if (!out.length) break;
    }
    return out;
  }
}

const EPS = 1e-5;
function outside(planes: [number, number, number][], p: number[][], out: number[][][]) {
  let within = true;
  for (const [nx, nz, c] of planes) {
    let lo = Infinity, hi = -Infinity;
    for (const v of p) { const d = nx * v[0] + nz * v[1] - c; if (d < lo) lo = d; if (d > hi) hi = d; }
    if (hi <= EPS) { out.push(p); return; }
    if (lo < -EPS) within = false;
  }
  if (within) return;
  for (const [nx, nz, c] of planes) {
    if (p.some((v) => nx * v[0] + nz * v[1] < c - EPS)) {
      const rest = clipHalf(p, -nx, -nz, -c);
      if (rest.length >= 3 && Math.abs(signed(rest)) > 1e-7) out.push(rest);
    }
    p = clipHalf(p, nx, nz, c);
    if (p.length < 3) return;
  }
}

export const clipBox = (p: number[][], x0: number, z0: number, x1: number, z1: number) => {
  for (const [nx, nz, c] of [[1, 0, x0], [-1, 0, -x1], [0, 1, z0], [0, -1, -z1]]) { p = clipHalf(p, nx, nz, c); if (p.length < 3) return []; }
  return p;
};
