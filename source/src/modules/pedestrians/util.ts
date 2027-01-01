import type { XZ } from '../../core/data.ts';

export type Rng = () => number;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const range = (r: Rng, a: number, b: number) => a + (b - a) * r();
export const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
export const angleDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
export const cellKey = (i: number, j: number) => ((i & 0x3fff) << 14) | (j & 0x3fff);
export const dist = (dx: number, dz: number) => Math.sqrt(dx * dx + dz * dz);

export class Grid<T> {
  readonly cells = new Map<number, T[]>();
  readonly size: number;
  private lastK = -1; private lastC: T[] | undefined;
  constructor(size: number) { this.size = size; }
  insert(item: T, x0: number, z0: number, x1 = x0, z1 = z0) {
    const s = this.size, i1 = Math.floor(x1 / s), j0 = Math.floor(z0 / s), j1 = Math.floor(z1 / s);
    this.lastK = -1;
    for (let i = Math.floor(x0 / s); i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = cellKey(i, j), c = this.cells.get(k);
        if (c) c.push(item); else this.cells.set(k, [item]);
      }
  }
  remove(item: T, x0: number, z0: number, x1: number, z1: number) {
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++)
      for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
        const c = this.cells.get(cellKey(i, j)), k = c ? c.indexOf(item) : -1;
        if (k >= 0) c!.splice(k, 1);
      }
  }
  at(x: number, z: number): T[] | undefined {
    const k = cellKey(Math.floor(x / this.size), Math.floor(z / this.size));
    if (k !== this.lastK) { this.lastK = k; this.lastC = this.cells.get(k); }
    return this.lastC;
  }
  touches(x0: number, z0: number, x1: number, z1: number, test: (t: T) => boolean) {
    const s = this.size, i1 = Math.floor(x1 / s), j1 = Math.floor(z1 / s);
    for (let i = Math.floor(x0 / s); i <= i1; i++)
      for (let j = Math.floor(z0 / s); j <= j1; j++) {
        const c = this.cells.get(cellKey(i, j));
        if (c) for (let k = 0; k < c.length; k++) if (test(c[k])) return true;
      }
    return false;
  }
  near(x: number, z: number, r: number): T[] {
    const s = this.size, out: T[] = [];
    let many: Set<T> | undefined;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const c = this.cells.get(cellKey(i, j));
        if (!c) continue;
        if (!many && !out.length) { for (const t of c) out.push(t); continue; }
        many ??= new Set(out);
        for (const t of c) if (!many.has(t)) { many.add(t); out.push(t); }
      }
    return out;
  }
}

export function segT(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  return l < 1e-12 ? 0 : clamp(((px - ax) * dx + (pz - az) * dz) / l, 0, 1);
}

export function segCross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): [number, number] | null {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den;
  if (t < 0 || t > 1) return null;
  const u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return u >= 0 && u <= 1 ? [t, u] : null;
}
export function crosses(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const o1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax), o2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  if ((o1 > 0 && o2 > 0) || (o1 < 0 && o2 < 0)) return false;
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export class Shape {
  x0 = Infinity; z0 = Infinity; x1 = -Infinity; z1 = -Infinity;
  private e: number[][];
  private k: number;
  constructor(poly: XZ[][]) {
    let n = 0;
    for (const ring of poly) { n += ring.length; for (const p of ring) { if (p[0] < this.x0) this.x0 = p[0]; if (p[0] > this.x1) this.x1 = p[0]; if (p[1] < this.z0) this.z0 = p[1]; if (p[1] > this.z1) this.z1 = p[1]; } }
    const bands = n < 24 ? 1 : Math.min(64, Math.ceil(n / 8), Math.max(1, Math.ceil((this.z1 - this.z0) / 2)));
    this.k = bands === 1 ? 0 : bands / (this.z1 - this.z0 + 1e-6);
    this.e = Array.from({ length: bands }, () => []);
    for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i];
      if (a[1] === b[1]) continue;
      const lo = this.band(Math.min(a[1], b[1])), hi = this.band(Math.max(a[1], b[1]));
      for (let m = lo; m <= hi; m++) this.e[m].push(a[0], a[1], b[0], b[1]);
    }
  }
  private band(z: number) { return Math.min(this.e.length - 1, Math.max(0, Math.floor((z - this.z0) * this.k))); }
  has(x: number, z: number) {
    if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) return false;
    const e = this.e[this.band(z)];
    let inside = false;
    for (let i = 0; i < e.length; i += 4) {
      const az = e[i + 1], bz = e[i + 3];
      if ((az > z) !== (bz > z) && x < ((e[i + 2] - e[i]) * (z - az)) / (bz - az) + e[i]) inside = !inside;
    }
    return inside;
  }
}

export interface Sample { x: number; z: number; dx: number; dz: number }

export class Line {
  readonly p: number[];
  readonly c: number[];
  readonly len: number;
  readonly n: number;
  constructor(pts: number[]) {
    const out = [pts[0], pts[1]], c = [0];
    let x = pts[0], z = pts[1], len = 0;
    for (let i = 2; i < pts.length; i += 2) {
      const d = dist(pts[i] - x, pts[i + 1] - z);
      if (d > 0.05) { x = pts[i]; z = pts[i + 1]; len += d; out.push(x, z); c.push(len); }
    }
    if (out.length === 2) { out.push(pts[pts.length - 2], pts[pts.length - 1]); c.push(dist(out[2] - x, out[3] - z)); }
    this.p = out; this.c = c; this.n = c.length; this.len = c[c.length - 1];
  }
  static of(pts: XZ[]) {
    const out = new Array<number>(pts.length * 2);
    for (let i = 0; i < pts.length; i++) { out[i * 2] = pts[i][0]; out[i * 2 + 1] = pts[i][1]; }
    return new Line(out);
  }
  box(): [number, number, number, number] {
    const p = this.p;
    let x0 = p[0], z0 = p[1], x1 = x0, z1 = z0;
    for (let i = 2; i < p.length; i += 2) { const x = p[i], z = p[i + 1]; if (x < x0) x0 = x; else if (x > x1) x1 = x; if (z < z0) z0 = z; else if (z > z1) z1 = z; }
    return [x0, z0, x1, z1];
  }
  seg(s: number) {
    let lo = 0, hi = this.n - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.c[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  sample(s: number, o: Sample = { x: 0, z: 0, dx: 0, dz: 0 }): Sample {
    s = clamp(s, 0, this.len);
    const i = this.seg(s), l = this.c[i + 1] - this.c[i] || 1e-6, p = this.p;
    const ax = p[i * 2], az = p[i * 2 + 1];
    o.dx = (p[i * 2 + 2] - ax) / l; o.dz = (p[i * 2 + 3] - az) / l;
    o.x = ax + o.dx * (s - this.c[i]); o.z = az + o.dz * (s - this.c[i]);
    return o;
  }
  project(x: number, z: number, s0 = 0, s1 = this.len) {
    let best = Infinity, bs = s0;
    const p = this.p, last = this.seg(s1);
    for (let i = this.seg(s0); i <= last; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3];
      const t = segT(x, z, ax, az, bx, bz), d = (ax + (bx - ax) * t - x) ** 2 + (az + (bz - az) * t - z) ** 2;
      if (d < best) { best = d; bs = this.c[i] + t * (this.c[i + 1] - this.c[i]); }
    }
    return bs;
  }
  slice(s0: number, s1: number): number[] {
    const a = this.sample(s0), out = [a.x, a.z];
    for (let i = this.seg(s0) + 1; i < this.n - 1 && this.c[i] < s1 - 0.05; i++) if (this.c[i] > s0 + 0.05) out.push(this.p[i * 2], this.p[i * 2 + 1]);
    const b = this.sample(s1);
    out.push(b.x, b.z);
    return out;
  }
  offset(d: number): number[] {
    const p = this.p, out: number[] = [];
    for (let i = 0; i < this.n; i++) {
      const a = Math.max(i - 1, 0), b = Math.min(i + 1, this.n - 1);
      let x0 = 0, z0 = 0, x1 = 0, z1 = 0;
      if (i > a) { const l = this.c[i] - this.c[a] || 1; x0 = (p[i * 2] - p[a * 2]) / l; z0 = (p[i * 2 + 1] - p[a * 2 + 1]) / l; }
      if (b > i) { const l = this.c[b] - this.c[i] || 1; x1 = (p[b * 2] - p[i * 2]) / l; z1 = (p[b * 2 + 1] - p[i * 2 + 1]) / l; }
      if (i === a) { x0 = x1; z0 = z1; }
      if (i === b) { x1 = x0; z1 = z0; }
      let mx = -(z0 + z1), mz = x0 + x1;
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml; mz /= ml;
      const k = d / Math.max(0.5, -z0 * mx + x0 * mz);
      out.push(p[i * 2] + mx * k, p[i * 2 + 1] + mz * k);
    }
    return out;
  }
}
