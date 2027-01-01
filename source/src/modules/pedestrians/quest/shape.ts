import type { XZ } from '../../../core/data.ts';
import { clamp, segT } from '../util.ts';
import type { PedArea } from './api.ts';

export const WIDEST = 400;

export class Shape {
  readonly pts: number[];
  readonly r: number;
  readonly x: number; readonly z: number;
  readonly bound: number;
  private x0: number; private z0: number; private x1: number; private z1: number;
  cx = 0; cz = 0;

  private constructor(pts: number[], r: number) {
    this.pts = pts; this.r = r;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); z0 = Math.min(z0, pts[i + 1]); z1 = Math.max(z1, pts[i + 1]); }
    this.x0 = x0 - r; this.z0 = z0 - r; this.x1 = x1 + r; this.z1 = z1 + r;
    this.x = (x0 + x1) / 2; this.z = (z0 + z1) / 2;
    this.bound = Math.hypot(x1 - x0, z1 - z0) / 2 + r;
  }

  static of(a: PedArea | null | undefined): Shape | null {
    if (!a || !Number.isFinite(a.r) || a.r <= 0) return null;
    const r = clamp(a.r, 1, WIDEST);
    if ('path' in a) {
      const pts: number[] = [];
      for (const p of (a.path ?? []) as readonly XZ[]) if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) pts.push(p[0], p[1]);
      return pts.length ? new Shape(pts, r) : null;
    }
    return Number.isFinite(a.x) && Number.isFinite(a.z) ? new Shape([a.x, a.z], r) : null;
  }

  gap(x: number, z: number) {
    const P = this.pts;
    this.cx = P[0]; this.cz = P[1];
    let best = (x - P[0]) ** 2 + (z - P[1]) ** 2;
    for (let i = 2; i < P.length; i += 2) {
      const ax = P[i - 2], az = P[i - 1], t = segT(x, z, ax, az, P[i], P[i + 1]), qx = ax + (P[i] - ax) * t, qz = az + (P[i + 1] - az) * t;
      const d = (x - qx) ** 2 + (z - qz) ** 2;
      if (d < best) { best = d; this.cx = qx; this.cz = qz; }
    }
    return Math.sqrt(best) - this.r;
  }

  has(x: number, z: number, pad = 0) {
    return x > this.x0 - pad && x < this.x1 + pad && z > this.z0 - pad && z < this.z1 + pad && this.gap(x, z) < pad;
  }
}
