const W = 48, H = 32;
const RING = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1, 0.7, 0.7, -0.7, 0.7, 0.7, -0.7, -0.7, -0.7];
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Cover {
  private through = new Float32Array(W * H);
  private touched = false;
  private e: ArrayLike<number> = [];
  private fx = 1; private fy = 1;
  private x = 0; private y = 0; private sx = 1; private sy = 1;
  private cut = -1e5;

  constructor() { this.through.fill(1); }

  begin(view: ArrayLike<number>, fx: number, fy: number) {
    this.e = view; this.fx = fx * W * 0.5; this.fy = fy * H * 0.5;
    if (this.touched) this.through.fill(1);
    this.touched = false;
  }

  place(x: number, y: number, z: number, wide: number, tall: number, low: number) {
    const e = this.e, d = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
    if (d < wide * 0.5 + 0.3) return false;
    this.x = W * 0.5 + ((e[0] * x + e[4] * y + e[8] * z + e[12]) / d) * this.fx;
    this.y = H * 0.5 + ((e[1] * x + e[5] * y + e[9] * z + e[13]) / d) * this.fy;
    this.sx = (wide / d) * this.fx; this.sy = (tall / d) * this.fy;
    this.cut = (low - y) / tall;
    return this.sx > 0.8 && this.sy > 0.8;
  }

  seen() {
    let sum = 0, n = 0;
    for (let k = 0; k < RING.length; k += 2) {
      if (RING[k + 1] * 0.27 < this.cut - 0.05) continue;
      const i = Math.floor(this.x + RING[k] * 0.27 * this.sx), j = Math.floor(this.y + RING[k + 1] * 0.27 * this.sy);
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      sum += this.through[j * W + i]; n++;
    }
    return n ? sum / n : 1;
  }

  add(alpha: number) {
    const rx = this.sx * 0.29, ry = this.sy * 0.29;
    const i0 = Math.max(0, Math.ceil(this.x - rx - 0.5)), i1 = Math.min(W - 1, Math.floor(this.x + rx - 0.5));
    const j0 = Math.max(0, Math.ceil(Math.max(this.y - ry, this.y + this.cut * this.sy) - 0.5)), j1 = Math.min(H - 1, Math.floor(this.y + ry - 0.5));
    for (let j = j0; j <= j1; j++) {
      const v = (j + 0.5 - this.y) / ry;
      for (let i = i0; i <= i1; i++) {
        const u = (i + 0.5 - this.x) / rx, r = u * u + v * v;
        if (r >= 1) continue;
        this.through[j * W + i] *= 1 - alpha * sat(2 - 2 * r);
        this.touched = true;
      }
    }
  }
}
