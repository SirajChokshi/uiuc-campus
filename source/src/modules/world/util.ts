import type { Bounds, XZ } from '../../core/data.ts';

export const CHUNK = 256;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const cellKey = (i: number, j: number) => (i + 8192) * 16384 + (j + 8192);
export const chunkId = (x: number, z: number) => cellKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK));

export function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function hash2(x: number, y: number, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function rng(seed: number) {
  let h = seed | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function noise(x: number, y: number, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash2(i, j, s), hash2(i + 1, j, s), a), lerp(hash2(i, j + 1, s), hash2(i + 1, j + 1, s), a), b);
}

export function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k);
  if (a) a.push(v); else m.set(k, [v]);
}

export class Grid<T> {
  cells = new Map<number, T[]>();
  size: number;
  constructor(size: number) { this.size = size; }
  add(item: T, x0: number, z0: number, x1 = x0, z1 = z0) {
    const s = this.size;
    const i0 = Math.floor(Math.min(x0, x1) / s), i1 = Math.floor(Math.max(x0, x1) / s);
    const j0 = Math.floor(Math.min(z0, z1) / s), j1 = Math.floor(Math.max(z0, z1) / s);
    if ((i1 - i0) * (j1 - j0) > 20000) return;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) push(this.cells, cellKey(i, j), item);
  }
  addB(item: T, b: Bounds, pad = 0) { this.add(item, b.minX - pad, b.minZ - pad, b.maxX + pad, b.maxZ + pad); }
  at(x: number, z: number): T[] { return this.cells.get(cellKey(Math.floor(x / this.size), Math.floor(z / this.size))) ?? EMPTY; }
  some(x: number, z: number, r: number, f: (t: T) => boolean) {
    const s = this.size;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const c = this.cells.get(cellKey(i, j));
        if (c) for (const t of c) if (f(t)) return true;
      }
    return false;
  }
  near(x: number, z: number, r: number): T[] { return this.box(x - r, z - r, x + r, z + r); }
  box(x0: number, z0: number, x1: number, z1: number): T[] {
    const s = this.size, out = new Set<T>();
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++)
      for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
        const c = this.cells.get(cellKey(i, j));
        if (c) for (const t of c) out.add(t);
      }
    return [...out];
  }
}
const EMPTY: never[] = [];

export interface Probe { s: number; d: number; off: number }
const sharedProbe: Probe = { s: 0.5, d: 0.5, off: 0.5 };

export class Line {
  p: XZ[];
  s: number[];
  len: number;
  constructor(p: XZ[]) {
    this.p = p;
    this.s = new Array<number>(p.length).fill(0);
    for (let i = 1; i < p.length; i++) this.s[i] = this.s[i - 1] + dist(p[i - 1], p[i]);
    this.len = this.s[p.length - 1] ?? 0;
  }
  seg(d: number) {
    let lo = 0, hi = this.p.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.s[m] <= d) lo = m; else hi = m - 1; }
    return lo;
  }
  at(d: number): [number, number, number, number] {
    const i = this.seg(d), a = this.p[i], b = this.p[i + 1], l = this.s[i + 1] - this.s[i] || 1e-9;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, t = clamp(d - this.s[i], 0, l);
    return [a[0] + dx * t, a[1] + dz * t, dx, dz];
  }
  pt(d: number, off = 0): XZ { const [x, z, dx, dz] = this.at(d); return [x - dz * off, z + dx * off]; }
  slice(d0: number, d1: number): XZ[] {
    const out: XZ[] = [this.pt(d0)];
    for (let i = this.seg(d0) + 1; i < this.p.length && this.s[i] < d1 - 0.05; i++) if (this.s[i] > d0 + 0.05) out.push(this.p[i]);
    out.push(this.pt(d1));
    return out;
  }
  probe(k: number, x: number, z: number, out: Probe = sharedProbe) {
    const a = this.p[k], b = this.p[k + 1], l = this.s[k + 1] - this.s[k] || 1e-9;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, t = clamp((x - a[0]) * dx + (z - a[1]) * dz, 0, l);
    const ex = x - (a[0] + dx * t), ez = z - (a[1] + dz * t);
    out.s = this.s[k] + t; out.d = Math.sqrt(ex * ex + ez * ez); out.off = -ex * dz + ez * dx;
    return out;
  }
  probeAll(x: number, z: number, out: Probe = sharedProbe) {
    let best = Infinity, bs = 0, bo = 0;
    for (let i = 0; i < this.p.length - 1; i++) { this.probe(i, x, z, out); if (out.d < best) { best = out.d; bs = out.s; bo = out.off; } }
    out.s = bs; out.d = best; out.off = bo;
    return out;
  }
  project(x: number, z: number): [number, number, number] {
    let best = Infinity, bs = 0, bo = 0;
    for (let i = 0; i < this.p.length - 1; i++) {
      const [ax, az] = this.p[i], [bx, bz] = this.p[i + 1], l = this.s[i + 1] - this.s[i] || 1e-9;
      const dx = (bx - ax) / l, dz = (bz - az) / l, t = clamp((x - ax) * dx + (z - az) * dz, 0, l);
      const ex = x - ax - dx * t, ez = z - az - dz * t, d = Math.hypot(ex, ez);
      if (d < best) { best = d; bs = this.s[i] + t; bo = -ex * dz + ez * dx; }
    }
    return [bs, best, bo];
  }
}

export function dedupe(p: XZ[], eps = 0.05): XZ[] {
  const out: XZ[] = [];
  for (const q of p) if (Number.isFinite(q[0]) && Number.isFinite(q[1]) && (!out.length || dist(out[out.length - 1], q) > eps)) out.push(q);
  if (out.length > 1 && p.length > 1) {
    const last = p[p.length - 1];
    if (out[out.length - 1] !== last && Number.isFinite(last[0])) out[out.length - 1] = last;
  }
  return out;
}

export function cleanRing(r: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const q of r ?? []) if (Number.isFinite(q[0]) && Number.isFinite(q[1]) && (!out.length || dist(out[out.length - 1], q) > 0.05)) out.push(q);
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= 0.05) out.pop();
  return out;
}

export function densify(p: XZ[], step: number): XZ[] {
  const out: XZ[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k < n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
    out.push(b);
  }
  return out;
}

export function miters(p: XZ[], limit = 2): XZ[] {
  const n = p.length, dirs: XZ[] = [];
  for (let i = 0; i < n - 1; i++) { const l = dist(p[i], p[i + 1]) || 1; dirs.push([(p[i + 1][0] - p[i][0]) / l, (p[i + 1][1] - p[i][1]) / l]); }
  return p.map((_, i) => {
    const a = dirs[Math.max(0, i - 1)], b = dirs[Math.min(n - 2, i)];
    let mx = -(a[1] + b[1]), mz = a[0] + b[0];
    const l = Math.hypot(mx, mz);
    if (l < 1e-6) return [-a[1], a[0]];
    mx /= l; mz /= l;
    const k = Math.min(limit, 1 / Math.max(0.2, mx * -a[1] + mz * a[0]));
    return [mx * k, mz * k];
  });
}
export const offsetLine = (p: XZ[], o: number, m = miters(p)): XZ[] => p.map((q, i) => [q[0] + m[i][0] * o, q[1] + m[i][1] * o]);

export function segX(a: XZ, b: XZ, c: XZ, d: XZ): [number, number] | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qx = c[0] - a[0], qz = c[1] - a[1], t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

export function inRing(r: XZ[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export class PolyIndex {
  private z0: number; private k: number; private n: number;
  private at: Int32Array; private edges: Float64Array;
  constructor(p: XZ[][], minZ: number, maxZ: number) {
    let n = 0;
    for (const r of p) n += r.length;
    const N = clamp(n >> 2, 1, 256), h = Math.max(maxZ - minZ, 1e-6), rows: number[][] = Array.from({ length: N }, () => []);
    this.z0 = minZ; this.k = N / h; this.n = N;
    for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      if (a[1] === b[1]) continue;
      for (let q = this.row(Math.min(a[1], b[1])); q <= this.row(Math.max(a[1], b[1])); q++) rows[q].push(a[0], a[1], b[0], b[1]);
    }
    this.at = new Int32Array(N + 1);
    for (let q = 0; q < N; q++) this.at[q + 1] = this.at[q] + rows[q].length;
    this.edges = new Float64Array(this.at[N]);
    for (let q = 0; q < N; q++) this.edges.set(rows[q], this.at[q]);
  }
  private row(z: number) { return clamp(Math.floor((z - this.z0) * this.k), 0, this.n - 1); }
  has(x: number, z: number) {
    const e = this.edges, q = this.row(z), end = this.at[q + 1];
    let inside = false;
    for (let i = this.at[q]; i < end; i += 4) {
      const az = e[i + 1], bz = e[i + 3];
      if (az > z !== bz > z && x < ((e[i + 2] - e[i]) * (z - az)) / (bz - az) + e[i]) inside = !inside;
    }
    return inside;
  }
}

export function inPoly(p: XZ[][], x: number, z: number) {
  if (!inRing(p[0], x, z)) return false;
  for (let i = 1; i < p.length; i++) if (inRing(p[i], x, z)) return false;
  return true;
}
export function area(r: XZ[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
export function bbox(p: XZ[]): Bounds {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of p) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; }
  return { minX, minZ, maxX, maxZ };
}
export function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9, t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1);
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
export function edgeDist(p: XZ[][], x: number, z: number) {
  let d = Infinity;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(x, z, r[j], r[i]));
  return d;
}

export interface OBB { cx: number; cz: number; ux: number; uz: number; hl: number; hw: number }
export function obb(r: XZ[]): OBB {
  let best: OBB | null = null, bestA = Infinity;
  const cands: number[] = [];
  const edges = r.map((a, i) => { const b = r[(i + 1) % r.length]; return [dist(a, b), Math.atan2(b[1] - a[1], b[0] - a[0])]; }).sort((a, b) => b[0] - a[0]);
  for (const [, ang] of edges) { if (cands.length >= 12) break; cands.push(ang); }
  for (const ang of cands) {
    const ux = Math.cos(ang), uz = Math.sin(ang);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of r) { const u = x * ux + z * uz, v = -x * uz + z * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (A < bestA - 1e-6) {
      bestA = A;
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2, cx = u * ux - v * uz, cz = u * uz + v * ux, hl = (u1 - u0) / 2, hw = (v1 - v0) / 2;
      best = hl >= hw ? { cx, cz, ux, uz, hl, hw } : { cx, cz, ux: -uz, uz: ux, hl: hw, hw: hl };
    }
  }
  return best!;
}
export const obbPt = (o: OBB, u: number, v: number): XZ => [o.cx + o.ux * u - o.uz * v, o.cz + o.uz * u + o.ux * v];

export function clipHalf(p: number[][], nx: number, nz: number, c: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = a[0] * nx + a[1] * nz - c, db = b[0] * nx + b[1] * nz - c;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db), q = new Array<number>(a.length);
      for (let k = 0; k < a.length; k++) q[k] = a[k] + (b[k] - a[k]) * t;
      out.push(q);
    }
  }
  return out;
}
