import type { Polygon, XZ } from '../../core/data.ts';
import { alongSeg, farther, leastDist, scan } from './climb/prep-grid.ts';

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export const rw = (r: Rect) => r.x1 - r.x0;
export const rd = (r: Rect) => r.z1 - r.z0;
export const rArea = (r: Rect) => Math.max(0, rw(r)) * Math.max(0, rd(r));
export const rCenter = (r: Rect): XZ => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
export const rPoly = (r: Rect): Polygon => [[[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]];
export const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, z0: r.z0 + d, x1: r.x1 - d, z1: r.z1 - d });
export const inRect = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
export const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function rectOf(pts: XZ[]): Rect {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return { x0, z0, x1, z1 };
}

export function area(r: XZ[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
export const polyArea = (p: Polygon) => (p[0] ? Math.abs(area(p[0])) - p.slice(1).reduce((s, h) => s + Math.abs(area(h)), 0) : 0);

export function inRing(ring: XZ[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
export function inPoly(p: Polygon, x: number, z: number) {
  if (!inRing(p[0], x, z)) return false;
  for (let i = 1; i < p.length; i++) if (inRing(p[i], x, z)) return false;
  return true;
}

export function segDist(px: number, pz: number, a: XZ, b: XZ): { d: number; t: number } {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 ? clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / l2, 0, 1) : 0;
  return { d: Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t), t };
}

export function nearestEdge(p: Polygon, x: number, z: number) {
  let best = { d: Infinity, x, z, nx: 0, nz: 0, len: 0, t: 0, a: [x, z] as XZ, b: [x, z] as XZ }, lim = Infinity;
  p.forEach((ring, ri) => {
    const s = (area(ring) > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = alongSeg(x, z, a[0], a[1], dx, dz);
      const u = x - a[0] - dx * t, v = z - a[1] - dz * t;
      if (u * u + v * v > lim) continue;
      const d = Math.hypot(u, v);
      if (d >= best.d) continue;
      lim = d * d * (1 + 1e-9);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      best = { d, x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, nx: (-(b[1] - a[1]) / len) * s, nz: ((b[0] - a[0]) / len) * s, len, t, a, b };
    }
  });
  return best;
}

export function edgeDist(p: Polygon, x: number, z: number) {
  return leastDist(p, x, z);
}

export function cleanPoly(p: Polygon, tol = 0.02): Polygon | null {
  const rings: XZ[][] = [];
  if (!Array.isArray(p)) return null;
  for (let ri = 0; ri < (p?.length ?? 0); ri++) {
    let r: XZ[] = [];
    for (const q of Array.isArray(p[ri]) ? p[ri] : []) {
      if (!q || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) continue;
      const l = r[r.length - 1];
      if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > tol) r.push([q[0], q[1]]);
    }
    if (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) <= tol) r.pop();
    r = straighten(r, tol);
    if (r.length < 3 || Math.abs(area(r)) < 0.05) {
      if (ri === 0) return null;
      continue;
    }
    if ((area(r) > 0) !== (ri === 0)) r.reverse();
    rings.push(r);
  }
  return rings.length ? rings : null;
}

export function straighten(r: XZ[], tol: number): XZ[] {
  let out = r.slice();
  for (let pass = 0; pass < 3 && out.length > 3; pass++) {
    const next: XZ[] = [];
    for (let i = 0; i < out.length; i++) {
      const a = next.length ? next[next.length - 1] : out[out.length - 1], b = out[i], c = out[(i + 1) % out.length];
      if (farther(b[0], b[1], a, c, tol) || out.length - (i - next.length) <= 3) next.push(b);
    }
    if (next.length === out.length) break;
    out = next;
  }
  return out;
}

export class Frame2 {
  ox: number; oz: number; angle: number; c: number; s: number;
  constructor(ox: number, oz: number, angle: number) {
    this.ox = ox; this.oz = oz; this.angle = angle; this.c = Math.cos(angle); this.s = Math.sin(angle);
  }
  toWorld(x: number, z: number): XZ { return [this.ox + x * this.c + z * this.s, this.oz - x * this.s + z * this.c]; }
  toLocal(x: number, z: number): XZ {
    const dx = x - this.ox, dz = z - this.oz;
    return [dx * this.c - dz * this.s, dx * this.s + dz * this.c];
  }
  polyToWorld(p: Polygon): Polygon { return p.map((r) => r.map(([x, z]) => this.toWorld(x, z))); }
  polyToLocal(p: Polygon): Polygon { return p.map((r) => r.map(([x, z]) => this.toLocal(x, z))); }

  static of(ring: XZ[]): Frame2 {
    let sx = 0, sz = 0;
    const edges: [number, number][] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      const t = Math.atan2(-dz, dx);
      edges.push([t, l]);
      sx += Math.cos(4 * t) * l; sz += Math.sin(4 * t) * l;
    }
    edges.sort((p, q) => q[1] - p[1]);
    let best = Math.atan2(sz, sx) / 4, score = -1; const cands = [best, ...edges.slice(0, 6).map((e) => e[0])];
    const diff = (a: number, b: number) => Math.atan2(Math.sin(4 * (a - b)), Math.cos(4 * (a - b))) / 4;
    for (const c of cands) {
      let sc = 0, off = 0;
      for (const [t, l] of edges) { const d = diff(t, c); if (Math.abs(d) < 0.05) { sc += l; off += d * l; } }
      if (sc > score + 1e-6) { score = sc; best = c + (sc ? off / sc : 0); }
    }
    let ang = diff(best, 0);
    if (Math.abs(ang) < 1e-4) ang = 0;
    const b = rectOf(ring);
    return new Frame2((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, ang);
  }
}

export class Grid {
  x0: number; z0: number; cell: number; w: number; h: number;
  constructor(r: Rect, cell: number, pad = 1) {
    this.cell = cell;
    this.x0 = r.x0 - pad * cell; this.z0 = r.z0 - pad * cell;
    this.w = Math.max(1, Math.ceil(rw(r) / cell) + 2 * pad); this.h = Math.max(1, Math.ceil(rd(r) / cell) + 2 * pad);
  }
  get n() { return this.w * this.h; }
  ci(x: number) { return Math.floor((x - this.x0) / this.cell); }
  cj(z: number) { return Math.floor((z - this.z0) / this.cell); }
  idx(x: number, z: number) {
    const i = this.ci(x), j = this.cj(z);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  cx(k: number) { return this.x0 + ((k % this.w) + 0.5) * this.cell; }
  cz(k: number) { return this.z0 + (Math.floor(k / this.w) + 0.5) * this.cell; }
  forRect(r: Rect, f: (k: number, i: number, j: number) => void) {
    const i0 = Math.max(0, this.ci(r.x0)), i1 = Math.min(this.w - 1, this.ci(r.x1));
    const j0 = Math.max(0, this.cj(r.z0)), j1 = Math.min(this.h - 1, this.cj(r.z1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * this.w + i, i, j);
  }
  fillInto(p: Polygon, into: Uint8Array, v = 1) {
    const b = rectOf(p[0]);
    if (!scan(this, p, Math.max(0, this.cj(b.z0)), Math.min(this.h - 1, this.cj(b.z1)), null, into, v)) this.fill(p, (k) => (into[k] = v));
  }
  fill(p: Polygon, f: (k: number) => void) {
    const b = rectOf(p[0]), j0 = Math.max(0, this.cj(b.z0)), j1 = Math.min(this.h - 1, this.cj(b.z1));
    if (scan(this, p, j0, j1, f)) return;
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.cell;
      xs.length = 0;
      for (const r of p) for (let i = 0, q = r.length - 1; i < r.length; q = i++) {
        const a = r[q], c = r[i];
        if (a[1] > z !== c[1] > z) xs.push(a[0] + ((z - a[1]) * (c[0] - a[0])) / (c[1] - a[1]));
      }
      xs.sort((m, n) => m - n);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - this.x0) / this.cell - 0.5)), i1 = Math.min(this.w - 1, Math.floor((xs[k + 1] - this.x0) / this.cell - 0.5));
        for (let i = i0; i <= i1; i++) f(j * this.w + i);
      }
    }
  }
}

export function maxRect(mask: ArrayLike<number>, w: number, win: [number, number, number, number]): [number, number, number, number] | null {
  const [i0, j0, i1, j1] = win, W = i1 - i0, hist = new Int32Array(W + 1), stack: number[] = [];
  let best: [number, number, number, number] | null = null, ba = 0;
  for (let j = j0; j < j1; j++) {
    for (let i = 0; i < W; i++) hist[i] = mask[j * w + i0 + i] ? hist[i] + 1 : 0;
    stack.length = 0;
    for (let i = 0; i <= W; i++) {
      while (stack.length && hist[stack[stack.length - 1]] >= hist[i]) {
        const hh = hist[stack.pop()!];
        if (!hh) continue;
        const left = stack.length ? stack[stack.length - 1] + 1 : 0, a = hh * (i - left);
        if (a > ba) { ba = a; best = [i0 + left, j - hh + 1, i0 + i, j + 1]; }
      }
      stack.push(i);
    }
  }
  return best;
}
