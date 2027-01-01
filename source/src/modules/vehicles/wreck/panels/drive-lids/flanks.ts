import { FINISH, FINISH_STEP } from '../../../finish.ts';
import { RIG } from '../../../mesh.ts';

const S = 19;
const FIXED = RIG.fixed, DOOR = RIG.door;
export const SKIP0 = FINISH.wheel * FINISH_STEP - 0.5, SKIP1 = (FINISH.cabin + 1) * FINISH_STEP - 0.5;
const SLACK = 1e-6;

export class Flanks {
  readonly nz: number; readonly ny: number; readonly c: number; readonly z0: number; readonly y0: number; readonly inner: number;
  readonly left: Float32Array; readonly right: Float32Array;

  constructor(nz: number, ny: number, c: number, z0: number, y0: number, inner: number, left: Float32Array, right: Float32Array) {
    this.nz = nz; this.ny = ny; this.c = c; this.z0 = z0; this.y0 = y0; this.inner = inner; this.left = left; this.right = right;
  }

  scan(b: Float32Array, I: ArrayLike<number>, glass: boolean, from: number, to: number) {
    const { inner, left, right } = this;
    const za = this.z0 - SLACK, zb = this.z0 + this.nz * this.c + SLACK, ya = this.y0 - SLACK, yb = this.y0 + this.ny * this.c + SLACK;
    for (let t = from; t < to; t += 3) {
      const A = I[t] * S, B = I[t + 1] * S, D = I[t + 2] * S;
      const z = b[A + 2];
      if (z < za) { if (b[B + 2] < za && b[D + 2] < za) continue; }
      else if (z > zb && b[B + 2] > zb && b[D + 2] > zb) continue;
      const y = b[A + 1];
      if (y < ya) { if (b[B + 1] < ya && b[D + 1] < ya) continue; }
      else if (y > yb && b[B + 1] > yb && b[D + 1] > yb) continue;
      const x1 = b[A], x2 = b[B], x3 = b[D], lo = -Math.min(x1, x2, x3), hi = Math.max(x1, x2, x3);
      if (lo < inner && hi < inner) continue;
      const code = b[A + 18];
      if (code !== FIXED && code !== DOOR) continue;
      if (!glass) { const f = b[A + 12]; if (f >= SKIP0 && f < SKIP1) continue; }
      if (lo >= inner) this.draw(left, b, A, B, D, -1, lo);
      if (hi >= inner) this.draw(right, b, A, B, D, 1, hi);
    }
  }

  private draw(d: Float32Array, b: Float32Array, A: number, B: number, D: number, side: number, far: number) {
    const { nz, ny, c, z0, y0 } = this;
    const az = (b[A + 2] - z0) / c, bz = (b[B + 2] - z0) / c, cz = (b[D + 2] - z0) / c;
    const i0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), i1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    if (i0 > i1) return;
    const ay = (b[A + 1] - y0) / c, by = (b[B + 1] - y0) / c, cy = (b[D + 1] - y0) / c;
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy)));
    if (j0 > j1) return;
    if (i1 - i0 <= 1 && j1 - j0 <= 1) {
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (far > d[j * nz + i]) d[j * nz + i] = far;
      return;
    }
    const ez = bz - az, ey = by - ay, fz = cz - az, fy = cy - ay, det = ez * fy - fz * ey;
    if (Math.abs(det) < 1e-8) return;
    const ax = b[A] * side, ex = b[B] * side - ax, fx = b[D] * side - ax;
    for (let j = j0; j <= j1; j++) {
      const py = j + 0.5 - ay, pu = fz * py, pw = ez * py, row = j * nz;
      for (let i = i0; i <= i1; i++) {
        const pz = i + 0.5 - az, u = (pz * fy - pu) / det;
        if (u < -0.05) continue;
        const w = (pw - pz * ey) / det;
        if (w < -0.05 || u + w > 1.05) continue;
        const x = ax + ex * u + fx * w;
        if (x > d[row + i]) d[row + i] = x;
      }
    }
  }
}
