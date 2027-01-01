import type { Bounds, XZ } from '../../../core/data.ts';
import { triangulate } from '../areas.ts';
import { area, bbox, clipHalf } from '../util.ts';

export interface Cell {
  ring: XZ[];
  b: Bounds;
  planes: [number, number, number][];
  y0: number; y1: number;
  ox: number; oz: number; ux: number; uz: number; len: number;
}

export const ringX = (r: XZ[]): XZ[] => (area(r) < 0 ? [...r].reverse() : r);

export function cellOf(r: XZ[], y0: number, y1 = y0, o: XZ = r[0], u: XZ = [1, 0], len = 1): Cell {
  const ring = ringX(r), planes: Cell['planes'] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    planes.push([nx, nz, nx * a[0] + nz * a[1]]);
  }
  return { ring, b: bbox(ring), planes, y0, y1, ox: o[0], oz: o[1], ux: u[0], uz: u[1], len: Math.max(len, 1e-3) };
}

export function inCell(c: Cell, x: number, z: number, pad = 1e-6) {
  const b = c.b;
  if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) return false;
  const p = c.planes;
  for (let i = 0; i < p.length; i++) if (p[i][0] * x + p[i][1] * z < p[i][2] - pad) return false;
  return true;
}

export function cellY(c: Cell, x: number, z: number) {
  if (c.y0 === c.y1) return c.y0;
  const t = ((x - c.ox) * c.ux + (z - c.oz) * c.uz) / c.len;
  return c.y0 + (c.y1 - c.y0) * (t < 0 ? 0 : t > 1 ? 1 : t);
}

export const overlap = (a: Bounds, b: Bounds, pad = 0) => a.minX <= b.maxX + pad && a.maxX >= b.minX - pad && a.minZ <= b.maxZ + pad && a.maxZ >= b.minZ - pad;

const turn = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
export function convex(r: XZ[]) {
  for (let i = 0, n = r.length; i < n; i++) if (turn(r[i], r[(i + 1) % n], r[(i + 2) % n]) < -1e-7) return false;
  return true;
}

export function pieces(r: XZ[]): XZ[][] {
  const ring = ringX(r);
  if (convex(ring)) return [ring];
  const { pts, idx } = triangulate([ring]);
  const list: number[][] = [];
  const A = (p: number[]) => area(p.map((i) => pts[i]));
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], a = A(t);
    if (Math.abs(a) > 1e-6) list.push(a < 0 ? t.reverse() : t);
  }
  const ok = (p: number[]) => p.every((v, i) => turn(pts[v], pts[p[(i + 1) % p.length]], pts[p[(i + 2) % p.length]]) >= -1e-7);
  for (let merged = true; merged;) {
    merged = false;
    outer: for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const P = list[i], Q = list[j];
      for (let a = 0; a < P.length; a++) {
        const u = P[a], v = P[(a + 1) % P.length], k = Q.indexOf(v);
        if (k < 0 || Q[(k + 1) % Q.length] !== u) continue;
        const M: number[] = [];
        for (let m = 1; m <= P.length; m++) M.push(P[(a + m) % P.length]);
        for (let m = 2; m < Q.length; m++) M.push(Q[(k + m) % Q.length]);
        if (!ok(M)) continue;
        list[i] = M; list.splice(j, 1); merged = true;
        break outer;
      }
    }
  }
  return list.map((p) => p.map((i) => pts[i])).map((q) => q.filter((v, i) => Math.abs(turn(q[(i + q.length - 1) % q.length], v, q[(i + 1) % q.length])) > 1e-7));
}

export function inside(planes: Cell['planes'], p: number[][]) {
  for (let i = 0; i < planes.length; i++) { const q = planes[i]; p = clipHalf(p, q[0], q[1], q[2]); if (p.length < 3) return []; }
  return p;
}

export const THIN = 0.001;
export const SEAM = 0.06;

function width(p: number[][]) {
  let w = Infinity;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-9) continue;
    let far = 0;
    for (let j = 0; j < n; j++) far = Math.max(far, Math.abs((b[0] - a[0]) * (p[j][1] - a[1]) - (b[1] - a[1]) * (p[j][0] - a[0])) / l);
    if (far < w) w = far;
    if (w < THIN) return w;
  }
  return w === Infinity ? 0 : w;
}

const off = (a: number[], b: number[], c: number[]) => {
  const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
  return l < 1e-9 ? 0 : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l;
};
function solid(p: number[][]): number[][] {
  const q: number[][] = [], E = THIN / 10;
  for (let i = 0; i < p.length; i++) {
    const v = p[i], k = q.length;
    if (k && Math.abs(v[0] - q[k - 1][0]) < E && Math.abs(v[1] - q[k - 1][1]) < E && Math.hypot(v[0] - q[k - 1][0], v[1] - q[k - 1][1]) < E) continue;
    while (q.length > 1 && off(q[q.length - 2], q[q.length - 1], v) < E) q.pop();
    q.push(v);
  }
  while (q.length > 2 && off(q[q.length - 2], q[q.length - 1], q[0]) < E) q.pop();
  while (q.length > 2 && off(q[q.length - 1], q[0], q[1]) < E) q.shift();
  return q.length < 3 || width(q) < THIN ? [] : q;
}

export function outside(planes: Cell['planes'], p: number[][]): number[][][] {
  let apart = false, within = true;
  for (let e = 0; e < planes.length; e++) {
    const pl = planes[e], nx = pl[0], nz = pl[1], c = pl[2];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < p.length; i++) { const v = p[i], d = nx * v[0] + nz * v[1] - c; if (d < lo) lo = d; if (d > hi) hi = d; }
    if (hi < -THIN) return [p];
    if (hi <= THIN) apart = true;
    if (lo < -THIN) within = false;
  }
  if (within) return [];
  if (apart) return [p];
  if (!solid(inside(planes, p.map((v) => [v[0], v[1]]))).length) return [p];
  const out: number[][][] = [];
  for (const [nx, nz, c] of planes) {
    if (p.some((v) => nx * v[0] + nz * v[1] < c - THIN)) {
      const rest = solid(clipHalf(p, -nx, -nz, -c));
      if (rest.length) out.push(rest);
    }
    p = clipHalf(p, nx, nz, c);
    if (p.length < 3) break;
  }
  return out;
}

function hull(pts: XZ[]): XZ[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), h: XZ[] = [];
  for (const pass of [s, [...s].reverse()]) {
    const k = h.length + 1;
    for (const v of pass) { while (h.length > k && turn(h[h.length - 2], h[h.length - 1], v) <= 1e-10) h.pop(); h.push(v); }
    h.pop();
  }
  return h;
}

export function seams(a: Cell, b: Cell): Cell[] {
  const out: Cell[] = [];
  if (!overlap(a.b, b.b, SEAM)) return out;
  for (let i = 0; i < a.ring.length; i++) {
    const p = a.ring[i], q = a.ring[(i + 1) % a.ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 0.01 || !overlap(bbox([p, q]), b.b, SEAM)) continue;
    const ox = (q[1] - p[1]) / l, oz = -(q[0] - p[0]) / l;
    if (!b.ring.some((v) => (v[0] - p[0]) * ox + (v[1] - p[1]) * oz > THIN)) continue;
    const e = 2 * THIN, P = (v: XZ, d: number) => [v[0] + ox * d, v[1] + oz * d];
    const strip = cellOf([P(p, -e), P(q, -e), P(q, 2 * SEAM), P(p, 2 * SEAM)] as XZ[], 0);
    const gap = solid(inside(strip.planes, hull([...b.ring, ...b.ring.map((v): XZ => [v[0] - ox * SEAM, v[1] - oz * SEAM])])));
    if (!gap.length) continue;
    const left = without([a, b], gap);
    if (!left.length) continue;
    out.push(cellOf(gap as XZ[], cellY(a, p[0], p[1])));
  }
  return out;
}

export function without<T extends { b: Bounds; planes: Cell['planes'] }>(cells: readonly T[], p: number[][]): number[][][] {
  let parts: number[][][] | undefined;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i++) { const v = p[i]; if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0]; if (v[1] < z0) z0 = v[1]; if (v[1] > z1) z1 = v[1]; }
  for (let n = 0; n < cells.length; n++) {
    const c = cells[n], b = c.b;
    if (b.minX > x1 || b.maxX < x0 || b.minZ > z1 || b.maxZ < z0) continue;
    if (!parts) { const o = outside(c.planes, p); if (o.length === 1 && o[0] === p) continue; parts = o; }
    else {
      const next: number[][][] = [];
      for (const q of parts) for (const o of outside(c.planes, q)) next.push(o);
      parts = next;
    }
    if (!parts.length) break;
  }
  return parts ?? [p];
}

export function span(c: Cell, a: XZ, b: XZ): [number, number] | null {
  let t0 = 0, t1 = 1;
  for (const [nx, nz, k] of c.planes) {
    const d = nx * a[0] + nz * a[1] - k, r = nx * (b[0] - a[0]) + nz * (b[1] - a[1]);
    if (Math.abs(r) < 1e-9) { if (d < 0) return null; } else if (r > 0) t0 = Math.max(t0, -d / r); else t1 = Math.min(t1, -d / r);
    if (t1 <= t0) return null;
  }
  return [t0, t1];
}
