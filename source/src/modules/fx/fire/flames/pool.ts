import type { FireBatch } from '../batch.ts';

export const STRIDE = 32;

export class FlamePool {
  readonly data: Float32Array;
  readonly max: number;
  count = 0;
  private keys: Float32Array;
  private order: Uint16Array;
  private kept: Uint16Array;
  private keptCount = 0;

  constructor(max: number) {
    this.max = max;
    this.data = new Float32Array(max * STRIDE);
    this.keys = new Float32Array(max);
    this.order = new Uint16Array(max);
    this.kept = new Uint16Array(max);
  }

  next() { return this.count < this.max ? this.count++ * STRIDE : -1; }

  write(b: FireBatch, cx: number, cy: number, cz: number) {
    const d = this.data, k = this.keys, o = this.order, n = this.count;
    for (let i = 0; i < n; i++) {
      const j = i * STRIDE, x = d[j] - cx, y = d[j + 1] - cy, z = d[j + 2] - cz;
      const near = Math.max(0, Math.sqrt(x * x + y * y + z * z) - Math.max(0, d[j + 12] - 1) * 2);
      k[i] = near * near;
      o[i] = i;
    }
    const ids = o.subarray(0, n);
    ids.sort((a, c) => k[c] - k[a] || a - c);
    b.count = 0;
    this.keptCount = 0;
    for (let i = n - 1; i >= 0; i--) if (!this.covered(ids[i], cx, cy, cz)) this.kept[this.keptCount++] = ids[i];
    for (let i = this.keptCount - 1; i >= 0; i--) {
      const j = this.kept[i] * STRIDE, at = b.next();
      if (at < 0) break;
      for (let c = 0; c < STRIDE; c++) b.out[at + c] = d[j + c];
    }
    b.upload();
  }

  private covered(i: number, cx: number, cy: number, cz: number) {
    const d = this.data, j = i * STRIDE;
    if (d[j + 7] !== 0 && d[j + 7] !== 9) return false;
    const x = d[j] - cx, y = d[j + 1] - cy, z = d[j + 2] - cz, l = Math.hypot(x, y, z) || 1;
    const ux = x / l, uy = y / l, uz = z / l, h = Math.hypot(ux, uz);
    if (h < 0.5) return false;
    const w = d[j + 3], tall = d[j + 5], base = d[j + 1] - tall / 2;
    for (let k = this.keptCount - 1, m = 0; k >= 0 && m < 8; k--, m++) {
      const o = this.kept[k] * STRIDE;
      if ((d[o + 7] !== 0 && d[o + 7] !== 9) || d[o + 13] < 0.85 || d[o + 3] < w || d[o + 5] < tall) continue;
      const ex = d[o] - d[j], ey = d[o + 1] - d[j + 1], ez = d[o + 2] - d[j + 2];
      if (Math.abs(ex * ux + ey * uy + ez * uz) > 1.2) continue;
      if (Math.abs(ex * uz - ez * ux) / h > (d[o + 3] - w) * 0.3 + 0.05) continue;
      const foot = d[o + 1] - d[o + 5] / 2;
      if (foot <= base + 0.1 && foot + d[o + 5] >= base + tall && d[o + 12] >= d[j + 12] - 0.05) return true;
    }
    return false;
  }
}
