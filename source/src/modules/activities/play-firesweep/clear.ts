import type { Bounds, Building, Polygon, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';

const CELL = 16;
type Seg = [XZ, XZ];

class Buckets {
  private i0: number; private j0: number; private w: number; private h: number;
  private start: Int32Array; private items: Int32Array;
  constructor(box: Float64Array, n: number) {
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let k = 0; k < n; k++) {
      i0 = Math.min(i0, Math.floor(box[k * 4] / CELL)); j0 = Math.min(j0, Math.floor(box[k * 4 + 1] / CELL));
      i1 = Math.max(i1, Math.floor(box[k * 4 + 2] / CELL)); j1 = Math.max(j1, Math.floor(box[k * 4 + 3] / CELL));
    }
    if (!n) { i0 = j0 = 0; i1 = j1 = 0; }
    this.i0 = i0; this.j0 = j0; this.w = i1 - i0 + 1; this.h = j1 - j0 + 1;
    const start = (this.start = new Int32Array(this.w * this.h + 1)), h = this.h;
    const each = (fn: (c: number, k: number) => void) => {
      for (let k = 0; k < n; k++) {
        const a1 = Math.floor(box[k * 4 + 2] / CELL) - i0, b0 = Math.floor(box[k * 4 + 1] / CELL) - j0, b1 = Math.floor(box[k * 4 + 3] / CELL) - j0;
        for (let a = Math.floor(box[k * 4] / CELL) - i0; a <= a1; a++) for (let b = b0; b <= b1; b++) fn(a * h + b, k);
      }
    };
    each((c) => { start[c + 1]++; });
    for (let c = 0; c < this.w * this.h; c++) start[c + 1] += start[c];
    const fill = start.slice(0, -1); this.items = new Int32Array(start[this.w * this.h]);
    each((c, k) => { this.items[fill[c]++] = k; });
  }
  some(x0: number, z0: number, x1: number, z1: number, fn: (k: number) => boolean) {
    const a0 = Math.max(0, Math.floor(x0 / CELL) - this.i0), a1 = Math.min(this.w - 1, Math.floor(x1 / CELL) - this.i0);
    const b0 = Math.max(0, Math.floor(z0 / CELL) - this.j0), b1 = Math.min(this.h - 1, Math.floor(z1 / CELL) - this.j0);
    if (b0 > b1) return false;
    for (let a = a0; a <= a1; a++) for (let i = this.start[a * this.h + b0], e = this.start[a * this.h + b1 + 1]; i < e; i++) if (fn(this.items[i])) return true;
    return false;
  }
}

const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);

function gap(c: XZ, d: XZ, x: number, z: number) {
  const len = Math.hypot(c[0] - d[0], c[1] - d[1]);
  if (len < 1e-6) return Infinity;
  let best = Infinity;
  for (let s = 0; s < 2; s++) {
    const a = s ? d : c, b = s ? c : d, dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const t = Math.min(Math.max((x - a[0]) * dx + (z - a[1]) * dz, 0), len);
    const e = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (e < best) best = e;
  }
  return best;
}

export interface Drops { any: boolean; outlines: XZ[][]; crosses(a: XZ, b: XZ): boolean; gap(p: XZ, r: number): number }

export function clearance(walls: readonly Building[], fences: readonly Seg[], drops: Drops) {
  const coarse = new Set<number>();
  for (const f of fences) {
    const b = boundsOf(f);
    for (let i = Math.floor((b.minX - 2) / 32); i <= Math.floor((b.maxX + 2) / 32); i++) for (let j = Math.floor((b.minZ - 2) / 32); j <= Math.floor((b.maxZ + 2) / 32); j++) coarse.add((i + 4096) * 8192 + j + 4096);
  }
  const fenceCells = (x: number, z: number, r: number) => {
    if (!coarse.size) return false;
    for (let i = Math.floor((x - r) / 32), i1 = Math.floor((x + r) / 32); i <= i1; i++) for (let j = Math.floor((z - r) / 32), j1 = Math.floor((z + r) / 32); j <= j1; j++) if (coarse.has((i + 4096) * 8192 + j + 4096)) return true;
    return false;
  };
  const wb = new Float64Array(walls.length * 4), polys: Polygon[] = walls.map((b) => b.polygon);
  const put = (o: Float64Array, k: number, b: Bounds, m = 0) => { o[k * 4] = b.minX - m; o[k * 4 + 1] = b.minZ - m; o[k * 4 + 2] = b.maxX + m; o[k * 4 + 3] = b.maxZ + m; };
  polys.forEach((p, k) => put(wb, k, boundsOf(p[0])));
  const fb = new Float64Array(fences.length * 4);
  fences.forEach((f, k) => put(fb, k, boundsOf(f), 3.01));
  const W = new Buckets(wb, walls.length), F = new Buckets(fb, fences.length);
  const pits = drops.any ? drops.outlines.map((o) => boundsOf(o)) : [];
  let px = 0, pz = 0, qx = 0, qz = 0, x0 = 0, z0 = 0, x1 = 0, z1 = 0;
  const meets = (o: Float64Array, k: number) => o[k * 4] <= x1 && o[k * 4 + 2] >= x0 && o[k * 4 + 1] <= z1 && o[k * 4 + 3] >= z0;
  const wallIn = (k: number) => meets(wb, k), fenceIn = (k: number) => meets(fb, k);
  const covered = (k: number) => px >= wb[k * 4] && px <= wb[k * 4 + 2] && pz >= wb[k * 4 + 1] && pz <= wb[k * 4 + 3] && inPolygon(polys[k], px, pz);
  const close = (k: number) => px >= fb[k * 4] && px <= fb[k * 4 + 2] && pz >= fb[k * 4 + 1] && pz <= fb[k * 4 + 3] && gap(fences[k][0], fences[k][1], px, pz) < 3;
  const crosses = (k: number) => {
    if (!meets(fb, k)) return false;
    const [c, d] = fences[k];
    return side(px, pz, qx, qz, c[0], c[1]) * side(px, pz, qx, qz, d[0], d[1]) < 0 && side(c[0], c[1], d[0], d[1], px, pz) * side(c[0], c[1], d[0], d[1], qx, qz) < 0;
  };

  return (r: Road) => {
    const pts = r.points;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0], az = pts[i - 1][1], ex = pts[i][0] - ax, ez = pts[i][1] - az, len = Math.hypot(-ex, -ez), n = Math.max(1, Math.ceil(len / 6));
      x0 = Math.min(ax, ax + ex) - 0.01; x1 = Math.max(ax, ax + ex) + 0.01; z0 = Math.min(az, az + ez) - 0.01; z1 = Math.max(az, az + ez) + 0.01;
      const walled = W.some(x0, z0, x1, z1, wallIn), railed = F.some(x0, z0, x1, z1, fenceIn);
      const sunk = pits.length > 0 && pits.some((b) => b.minX - 4 <= x1 && b.maxX + 4 >= x0 && b.minZ - 4 <= z1 && b.maxZ + 4 >= z0);
      if (!walled && !railed && !sunk) continue;
      for (let c = 0; c < n; c += 12) {
        const end = Math.min(n, c + 12), m = (c + end) / 2;
        let here = walled;
        if (here && n > 12) {
          const u = ax + (ex * c) / n, v = ax + (ex * end) / n, y = az + (ez * c) / n, w = az + (ez * end) / n;
          x0 = Math.min(u, v) - 0.01; x1 = Math.max(u, v) + 0.01; z0 = Math.min(y, w) - 0.01; z1 = Math.max(y, w) + 0.01;
          here = W.some(x0, z0, x1, z1, wallIn);
        }
        const fenced = (railed || sunk) && fenceCells(ax + (ex * m) / n, az + (ez * m) / n, ((len / n) * (end - c)) / 2 + 3);
        if (!here && !fenced) continue;
        if (fenced) {
          px = ax + (ex * c) / n; pz = az + (ez * c) / n; qx = ax + (ex * end) / n; qz = az + (ez * end) / n;
          if (sunk && drops.crosses([px, pz], [qx, qz])) return false;
          x0 = Math.min(px, qx); x1 = Math.max(px, qx); z0 = Math.min(pz, qz); z1 = Math.max(pz, qz);
          if (railed && F.some(x0, z0, x1, z1, crosses)) return false;
        }
        for (let j = c; j <= end; j++) {
          px = ax + (ex * j) / n; pz = az + (ez * j) / n;
          if (fenced && ((sunk && drops.gap([px, pz], 3) < 3) || (railed && F.some(px, pz, px, pz, close)))) return false;
          if (here && W.some(px, pz, px, pz, covered)) return false;
        }
      }
    }
    return true;
  };
}
