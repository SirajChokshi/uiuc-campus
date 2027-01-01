

const S = 19, CELLS = 16, BIN = 0.1, BINS = 20, STEP = 0.2, ROOF = 16;
const THIRD = 1 / 3, TWO = 2 / 3;
const EPS = 1e-6;

export class HullSamples {
  readonly roof = new Float32Array(ROOF);
  readonly cover = new Float32Array(CELLS * BINS);
  any = false;
  private hw: number; private hl: number;
  private cab: number; private full: number;

  constructor(hw: number, hl: number, cab: number, full: number) { this.hw = hw; this.hl = hl; this.cab = cab; this.full = full; }

  private roofed(q0: number, q1: number, top: number) {
    const R = this.roof;
    for (let q = q0; q <= q1 && q < ROOF; q++) if (!(R[q] >= top || (R[q] >= this.cab && (q < 1 || q > 3)))) return false;
    return true;
  }

  private covered(c0: number, c1: number, b0: number, b1: number) {
    const C = this.cover;
    for (let c = c0; c <= c1; c++) for (let b = b0; b <= b1; b++) if (!(C[c * BINS + b] > this.full)) return false;
    return true;
  }

  run(v: Float32Array, I: ArrayLike<number>, t: number, budget: number) {
    const hw = this.hw, hl = this.hl, roof = this.roof, cover = this.cover, scale = 2 * hl;
    for (; t + 2 < I.length && budget > 0; t += 3) {
      budget--;
      const A = I[t] * S, code = v[A + 18];
      if (code > 0.5 && code < 3.5) continue;
      const B = I[t + 1] * S, C = I[t + 2] * S;
      const ax = v[A], ay = v[A + 1], az = v[A + 2], bx = v[B], by = v[B + 1], bz = v[B + 2], cx0 = v[C], cy0 = v[C + 1], cz0 = v[C + 2];
      const ylo = Math.min(ay, by, cy0), yhi = Math.max(ay, by, cy0), zlo = Math.min(az, bz, cz0);
      const flank = Math.abs(ax) > hw - 0.35 && ylo < BINS * BIN;
      let front = zlo < -hl + 16 * STEP && yhi > 0.8;
      if (!flank && !front) continue;
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx0 - ax, wy = cy0 - ay, wz = cz0 - az;
      const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx, area = Math.hypot(cx, cy, cz) / 2;
      if (area < 1e-4) continue;
      let side = flank && Math.abs(cx) / 2 / area > 0.7;
      if (!side && !front) continue;
      this.any = true;

      const zhi = Math.max(az, bz, cz0);
      if (front) {
        const xlo = Math.min(ax, bx, cx0), xhi = Math.max(ax, bx, cx0);
        if (xlo > 0.6 + EPS || xhi < -0.6 - EPS || yhi <= 0) front = false;
        else if (this.roofed(Math.max(0, Math.floor((zlo - EPS + hl) / STEP)), Math.max(0, Math.floor((zhi + EPS + hl) / STEP)), yhi + EPS)) front = false;
      }
      if (side) {
        if (yhi < -EPS) side = false;
        else {
          const c0 = cell((zlo - EPS + hl) / scale), c1 = cell((zhi + EPS + hl) / scale);
          const b0 = Math.max(0, Math.floor((ylo - EPS) / BIN)), b1 = Math.min(BINS - 1, Math.floor((yhi + EPS) / BIN));
          if (this.covered(c0, c1, b0, b1)) side = false;
        }
      }
      if (!side && !front) continue;

      const n = Math.min(60, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz), Math.hypot(ux - wx, uy - wy, uz - wz)) / 0.15)));
      const each = area / (n * n);
      budget -= n * n;
      for (let i = 0; i < n; i++) {
        const a0 = (i + THIRD) / n, a1 = (i + TWO) / n, last = n - i - 1;
        const x0 = ax + ux * a0, y0 = ay + uy * a0, z0 = az + uz * a0, x1 = ax + ux * a1, y1 = ay + uy * a1, z1 = az + uz * a1;
        for (let j = 0; j <= last; j++) {
          const b = (j + THIRD) / n;
          let y = y0 + wy * b, z = z0 + wz * b;
          if (front && Math.abs(x0 + wx * b) < 0.6) { const q = Math.max(0, Math.floor((z + hl) / STEP)); if (q < 16 && y > roof[q]) roof[q] = y; }
          if (side && y >= 0 && y < BINS * BIN) cover[cell((z + hl) / scale) * BINS + Math.floor(y / BIN)] += each;
          if (j < last) {
            const c = (j + TWO) / n;
            y = y1 + wy * c; z = z1 + wz * c;
            if (front && Math.abs(x1 + wx * c) < 0.6) { const q = Math.max(0, Math.floor((z + hl) / STEP)); if (q < 16 && y > roof[q]) roof[q] = y; }
            if (side && y >= 0 && y < BINS * BIN) cover[cell((z + hl) / scale) * BINS + Math.floor(y / BIN)] += each;
          }
        }
      }
    }
    return t;
  }
}

function cell(f: number) { return Math.min(CELLS - 1, Math.max(0, Math.floor(f * CELLS))); }
