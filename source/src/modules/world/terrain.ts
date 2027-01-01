import type { TerrainGrid } from '../../core/data.ts';
import { clamp } from './util.ts';

export class Terrain {
  x0: number; z0: number; cell: number; cols: number; rows: number;
  h: Float32Array;
  x1: number; z1: number;
  flat: boolean;

  constructor(t: TerrainGrid) {
    const stride = Math.max(1, Math.ceil(3 / t.cell));
    this.x0 = t.minX; this.z0 = t.minZ; this.cell = t.cell * stride;
    this.cols = Math.max(2, Math.ceil((t.cols - 1) / stride) + 1);
    this.rows = Math.max(2, Math.ceil((t.rows - 1) / stride) + 1);
    this.h = new Float32Array(this.cols * this.rows);
    let lo = Infinity, hi = -Infinity;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const v = t.heights[Math.min(t.rows - 1, r * stride) * t.cols + Math.min(t.cols - 1, c * stride)] || 0;
      this.h[r * this.cols + c] = v;
      if (v < lo) lo = v; if (v > hi) hi = v;
    }
    this.flat = hi - lo < 1e-3;
    this.x1 = this.x0 + (this.cols - 1) * this.cell; this.z1 = this.z0 + (this.rows - 1) * this.cell;
  }

  v(c: number, r: number) { return this.h[clamp(r, 0, this.rows - 1) * this.cols + clamp(c, 0, this.cols - 1)]; }

  at(x: number, z: number) {
    const fx = clamp((x - this.x0) / this.cell, 0, this.cols - 1.0001), fz = clamp((z - this.z0) / this.cell, 0, this.rows - 1.0001);
    const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, w = fz - r, i = r * this.cols + c, h = this.h, n = this.cols;
    if (u + w <= 1) return h[i] + (h[i + 1] - h[i]) * u + (h[i + n] - h[i]) * w;
    return h[i + n + 1] + (h[i + n] - h[i + n + 1]) * (1 - u) + (h[i + 1] - h[i + n + 1]) * (1 - w);
  }

  normal(x: number, z: number): [number, number, number] {
    if (this.flat) return [0, 1, 0];
    const d = this.cell * 0.5, nx = this.at(x - d, z) - this.at(x + d, z), nz = this.at(x, z - d) - this.at(x, z + d), ny = 2 * d, l = Math.hypot(nx, ny, nz);
    return [nx / l, ny / l, nz / l];
  }
}
