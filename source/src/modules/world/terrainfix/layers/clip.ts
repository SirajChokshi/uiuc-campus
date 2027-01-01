import type { Bounds, XZ } from '../../../../core/data.ts';
import { area, bbox, clipHalf } from '../../util.ts';

export interface Tris { pts: XZ[]; idx: number[] }
export interface Cutter { planes: [number, number, number][]; b: Bounds }

const EPS = 0.002;

export const meets = (a: Bounds, b: Bounds) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

export function boundsOf(p: number[][]): Bounds {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const q of p) { if (q[0] < minX) minX = q[0]; if (q[0] > maxX) maxX = q[0]; if (q[1] < minZ) minZ = q[1]; if (q[1] > maxZ) maxZ = q[1]; }
  return { minX, minZ, maxX, maxZ };
}

export function sizeOf(p: number[][]) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return Math.abs(a) / 2;
}

function solid(p: number[][]) {
  if (p.length < 3) return false;
  let l = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) l += Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
  return (4 * sizeOf(p)) / l > EPS;
}

const turn = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);

export function cutterOf(ring: XZ[]): Cutter {
  const r = area(ring) < 0 ? [...ring].reverse() : ring, planes: Cutter['planes'] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    planes.push([nx, nz, nx * a[0] + nz * a[1]]);
  }
  return { planes, b: bbox(r) };
}

export function cuttersOf({ pts, idx }: Tris): Cutter[] {
  const n = pts.length, owner = new Map<number, number>(), parts: (number[] | null)[] = [];
  const key = (a: number, b: number) => a * n + b;
  const claim = (k: number) => { const p = parts[k]!; p.forEach((a, i) => owner.set(key(a, p[(i + 1) % p.length]), k)); };
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], s = turn(pts[t[0]], pts[t[1]], pts[t[2]]);
    if (Math.abs(s) < 1e-8) continue;
    parts.push(s < 0 ? t.reverse() : t);
    claim(parts.length - 1);
  }
  const flat = (a: number, b: number, c: number) => turn(pts[a], pts[b], pts[c]) >= -1e-7;
  for (let k = 0; k < parts.length; k++) {
    for (let i = 0; parts[k] && i < parts[k]!.length; ) {
      const P = parts[k]!, u = P[i], v = P[(i + 1) % P.length], o = owner.get(key(v, u)), Q = o === undefined || o === k ? null : parts[o];
      if (!Q || P.length + Q.length > 18) { i++; continue; }
      const j = Q.indexOf(v);
      const M: number[] = [];
      for (let m = 1; m <= P.length; m++) M.push(P[(i + m) % P.length]);
      for (let m = 2; m < Q.length; m++) M.push(Q[(j + m) % Q.length]);
      const e = P.length - 1, L = M.length;
      if (!flat(M[L - 1], M[0], M[1]) || !flat(M[e - 1], M[e], M[e + 1])) { i++; continue; }
      owner.delete(key(u, v)); owner.delete(key(v, u));
      parts[k] = M; parts[o!] = null; claim(k); i = 0;
    }
  }
  const out: Cutter[] = [];
  for (const p of parts) if (p) {
    const r = p.map((i) => pts[i]).filter((v, i, a) => Math.abs(turn(a[(i + a.length - 1) % a.length], v, a[(i + 1) % a.length])) > 1e-7);
    if (r.length >= 3) out.push(cutterOf(r));
  }
  return out;
}

export function within(p: number[][], c: Cutter) {
  for (const [nx, nz, d] of c.planes) { p = clipHalf(p, nx, nz, d); if (p.length < 3) return []; }
  return solid(p) ? p : [];
}

export function without(p: number[][], c: Cutter): number[][][] | null {
  if (!within(p, c).length) return null;
  const out: number[][][] = [];
  for (const [nx, nz, d] of c.planes) {
    const rest = clipHalf(p, -nx, -nz, -d);
    if (solid(rest)) out.push(rest);
    p = clipHalf(p, nx, nz, d);
    if (p.length < 3) break;
  }
  return out;
}

export function outside(p: number[][], cutters: Cutter[]): number[][][] | null {
  const b = boundsOf(p);
  let parts: number[][][] | null = null;
  for (const c of cutters) {
    if (!meets(b, c.b)) continue;
    if (!parts) { parts = without(p, c); continue; }
    const next: number[][][] = [];
    for (const q of parts) { const r = without(q, c); if (r) next.push(...r); else next.push(q); }
    parts = next;
    if (!parts.length) break;
  }
  return parts;
}

export function trim(t: Tris, cutters: Cutter[]): { t: Tris; cut: number } {
  const pts = t.pts.slice(), idx: number[] = [];
  let cut = 0;
  for (let i = 0; i < t.idx.length; i += 3) {
    const tri = [t.pts[t.idx[i]], t.pts[t.idx[i + 1]], t.pts[t.idx[i + 2]]], parts = outside(tri, cutters);
    if (!parts) { idx.push(t.idx[i], t.idx[i + 1], t.idx[i + 2]); continue; }
    cut += sizeOf(tri);
    for (const q of parts) {
      cut -= sizeOf(q);
      const k = pts.length;
      for (const v of q) pts.push([v[0], v[1]]);
      for (let m = 1; m < q.length - 1; m++) idx.push(k, k + m, k + m + 1);
    }
  }
  return { t: cut > 0 ? { pts, idx } : t, cut };
}
