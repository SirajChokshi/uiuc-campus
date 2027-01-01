import * as THREE from 'three/webgpu';
import { T, type N } from '../../tsl.ts';

const W = 32, H = 16;

export class GlowTiles {
  static readonly ROWS = (W * H) / 4;
  private rows: THREE.Vector4[];
  private base: number;
  private mask = new Int32Array(W * H);
  private tiles = new Float64Array(W * H * 5);
  private filled = false;
  private px = 0;
  private py = 0;
  private v = new THREE.Vector3();

  constructor(rows: THREE.Vector4[], base: number) { this.rows = rows; this.base = base; }

  private fit(px: number, py: number) {
    if (px === this.px && py === this.py) return;
    this.px = px; this.py = py;
    const hw = 1 / (W * px), hh = 1 / (H * py), t = this.tiles;
    for (let j = 0, o = 0; j < H; j++) for (let i = 0; i < W; i++, o += 5) {
      const x = ((2 * i + 1) / W - 1) / px, y = ((2 * j + 1) / H - 1) / py, len = Math.sqrt(x * x + y * y + 1);
      const nx = Math.max(Math.abs(x) - hw, 0), ny = Math.max(Math.abs(y) - hh, 0);
      const s = Math.sqrt((hw * hw + hh * hh) / (nx * nx + ny * ny + 1));
      t[o] = x / len; t[o + 1] = y / len; t[o + 2] = -1 / len;
      t[o + 3] = s < 1 ? Math.sqrt(1 - s * s) : 0; t[o + 4] = s < 1 ? s : 1e9;
    }
  }

  fill(cam: THREE.Camera, halos: THREE.Vector4[], n: number) {
    if (!n) {
      if (this.filled) for (let k = 0; k < GlowTiles.ROWS; k++) this.rows[this.base + k].setScalar(0);
      this.filled = false;
      return;
    }
    this.filled = true;
    const e = cam.projectionMatrix.elements, m = this.mask, t = this.tiles, px = e[0], py = e[5];
    this.fit(px, py);
    m.fill(0);
    for (let i = 0; i < n; i++) {
      const h = halos[i], bit = 1 << i, r = h.w * 1.02 + 0.05, dist = Math.sqrt(h.x * h.x + h.y * h.y + h.z * h.z);
      if (dist <= r) { for (let k = 0; k < m.length; k++) m[k] |= bit; continue; }
      const { x, y, z } = this.v.set(h.x, h.y, h.z).transformDirection(cam.matrixWorldInverse);
      let x0 = 0, x1 = W - 1, y0 = 0, y1 = H - 1;
      if (z * dist + r < 0) {
        const near = -z * dist - r, far = r - z * dist;
        x0 = edge(x * dist - r, near, far, px, W, -1); x1 = edge(x * dist + r, near, far, px, W, 1);
        y0 = edge(y * dist - r, near, far, py, H, -1); y1 = edge(y * dist + r, near, far, py, H, 1);
      }
      const s = r / dist, c = Math.sqrt(1 - s * s);
      for (let j = y0; j <= y1; j++) for (let k = j * W + x0, end = j * W + x1, o = k * 5; k <= end; k++, o += 5) {
        if (x * t[o] + y * t[o + 1] + z * t[o + 2] >= c * t[o + 3] - s * t[o + 4]) m[k] |= bit;
      }
    }
    for (let k = 0; k < m.length; k += 4) this.rows[this.base + (k >> 2)].set(m[k], m[k + 1], m[k + 2], m[k + 3]);
  }

  at(arr: N, st: N): N {
    const t = T.ivec2(T.clamp(st.mul(T.vec2(W, H)), T.vec2(0), T.vec2(W - 0.5, H - 0.5))).toVar();
    const k = T.int(H - 1).sub(t.y).mul(T.int(W)).add(t.x).toVar();
    const row = arr.element(k.shiftRight(T.int(2)).add(T.int(this.base))).toVar(), part = k.bitAnd(T.int(3)).toVar();
    const pair = part.lessThan(2).select(row.xy, row.zw).toVar();
    return part.bitAnd(T.int(1)).equal(0).select(pair.x, pair.y);
  }
}

function edge(at: number, near: number, far: number, scale: number, count: number, side: number) {
  const q = (at / (at * side > 0 ? near : far)) * scale;
  return Math.min(count - 1, Math.max(0, Math.floor((q + 1) * 0.5 * count)));
}
