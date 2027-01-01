import type { CellBuckets } from '../core/geo-index.ts';
import type { Walkways } from '../modules/world/api.ts';
import { buckets } from './ground-vector.ts';

export const LANE = 7;
const LEAN = 0.15, W = 8;

export class BakedLanes implements Walkways {
  private f: Float64Array; private cells: CellBuckets;
  constructor(v: Int32Array) {
    const n = Math.floor(v.length / LANE), f = (this.f = new Float64Array(n * W)), box = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) {
      const q = i * LANE, ax = v[q] / 10, az = v[q + 1] / 10, bx = v[q + 2] / 10, bz = v[q + 3] / 10, len = Math.hypot(bx - ax, bz - az) || 1e-9;
      const hw = v[q + 4] / 10, sl = v[q + 5] / 10, sr = v[q + 6] / 10, r = hw + Math.max(sl, sr);
      f.set([ax, az, (bx - ax) / len, (bz - az) / len, len, hw, sl, sr], i * W);
      box.set([Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r], i * 4);
    }
    this.cells = buckets(box, 16);
  }
  get bytes() { return this.f.byteLength + this.cells.start.byteLength + this.cells.list.byteLength; }

  blocks(x: number, z: number, ux: number, uz: number, hu: number, hv: number) {
    const B = this.cells, S = B.size, R = Math.hypot(hu, hv), f = this.f;
    if (!B.w) return false;
    const i1 = Math.min(B.w - 1, Math.floor((x + R) / S) - B.i0), j0 = Math.max(0, Math.floor((z - R) / S) - B.j0), j1 = Math.min(B.h - 1, Math.floor((z + R) / S) - B.j0);
    for (let i = Math.max(0, Math.floor((x - R) / S) - B.i0); i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = i * B.h + j;
      for (let m = B.start[c], e = B.start[c + 1]; m < e; m++) {
        const o = B.list[m] * W, ax = f[o], az = f[o + 1], dx = f[o + 2], dz = f[o + 3], len = f[o + 4], hw = f[o + 5], sl = f[o + 6], sr = f[o + 7];
        const rx = x - ax, rz = z - az, co = Math.abs(ux * dx + uz * dz), si = Math.abs(uz * dx - ux * dz);
        const along = hu * co + hv * si, side = hu * si + hv * co, t = rx * dx + rz * dz, l = rz * dx - rx * dz;
        if (t + along <= LEAN || t - along >= len - LEAN) continue;
        const lo = -hw - sl, hi = hw + sr;
        if (sl || sr) { if (Math.max(l - side - lo, hi - l - side) >= hw * 2 - LEAN) continue; }
        else {
          if (Math.abs(l) - side >= hw - LEAN) continue;
          const cx = ax + (dx * len) / 2 - x, cz = az + (dz * len) / 2 - z, h = len / 2;
          if (Math.abs(cx * ux + cz * uz) >= hu + h * co + hw * si - LEAN || Math.abs(cz * ux - cx * uz) >= hv + h * si + hw * co - LEAN) continue;
        }
        return true;
      }
    }
    return false;
  }
}
