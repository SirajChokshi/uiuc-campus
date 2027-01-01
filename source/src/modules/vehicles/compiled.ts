import * as THREE from 'three';
import { vehicleGeometry, type Rig } from './mesh.ts';

export const STRIDE = 19;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

let srgb: Float64Array | null = null;
export function linearLevels() {
  if (!srgb) { const c = new THREE.Color(); srgb = Float64Array.from({ length: 256 }, (_, i) => c.setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r); }
  return srgb;
}

export class Components {
  a: ArrayLike<number> = new Float64Array(0);
  private own = new Float64Array(0);
  read(a: Attr, width: number) {
    const b = a as THREE.BufferAttribute;
    if (b.isBufferAttribute && !b.normalized && b.itemSize === width && b.array instanceof Float32Array) return (this.a = b.array);
    const n = a.count;
    if (this.own.length < n * width) this.own = new Float64Array(n * width);
    const o = this.own;
    for (let i = 0, k = 0; i < n; i++, k += width) { o[k] = a.getX(i); o[k + 1] = a.getY(i); if (width > 2) o[k + 2] = a.getZ(i); }
    return (this.a = o);
  }
  drop() { this.a = this.own; }
}

export class Packed {
  readonly buf: Float32Array;
  private idx: Uint32Array;
  count = 0;
  private n = 0;
  private top = 0;

  constructor(verts: number, indices: number) { this.buf = new Float32Array(verts * STRIDE); this.idx = new Uint32Array(indices); }

  shape(n: number, P: ArrayLike<number>, N: ArrayLike<number> | null, M: ArrayLike<number>, NM: ArrayLike<number>, rig: Rig) {
    const b = this.buf, first = this.count * STRIDE;
    const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8], m9 = M[9], m10 = M[10], m11 = M[11], m12 = M[12], m13 = M[13], m14 = M[14], m15 = M[15];
    const a0 = NM[0], a1 = NM[1], a2 = NM[2], a3 = NM[3], a4 = NM[4], a5 = NM[5], a6 = NM[6], a7 = NM[7], a8 = NM[8];
    const r0 = rig[0], r1 = rig[1], r2 = rig[2], r3 = rig[3];
    for (let i = 0, k = 0, o = first; i < n; i++, k += 3, o += STRIDE) {
      const x = P[k], y = P[k + 1], z = P[k + 2], w = 1 / (m3 * x + m7 * y + m11 * z + m15);
      b[o] = (m0 * x + m4 * y + m8 * z + m12) * w; b[o + 1] = (m1 * x + m5 * y + m9 * z + m13) * w; b[o + 2] = (m2 * x + m6 * y + m10 * z + m14) * w;
      if (N) {
        const p = N[k], q = N[k + 1], s = N[k + 2], u = a0 * p + a3 * q + a6 * s, v = a1 * p + a4 * q + a7 * s, t = a2 * p + a5 * q + a8 * s;
        const l = Math.sqrt(u * u + v * v + t * t) || 1;
        b[o + 3] = u / l; b[o + 4] = v / l; b[o + 5] = t / l;
      } else b[o + 4] = 1;
      b[o + 15] = r0; b[o + 16] = r1; b[o + 17] = r2; b[o + 18] = r3;
    }
    this.count += n;
    return first;
  }

  faces(I: THREE.BufferAttribute | null, verts: number, base: number, flip: boolean) {
    const out = this.idx, n = ((I ? I.count : verts) / 3 | 0) * 3, i1 = flip ? 2 : 1, i2 = 3 - i1;
    if (!n) return;
    let k = this.n, top = base + n - 1;
    if (I) {
      const src = I.array;
      top = 0;
      for (let i = 0; i < n; i += 3, k += 3) {
        const a = src[i], b = src[i + 1], c = src[i + 2];
        out[k] = base + a; out[k + i1] = base + b; out[k + i2] = base + c;
        if (a > top) top = a; if (b > top) top = b; if (c > top) top = c;
      }
      top += base;
    } else for (let i = 0; i < n; i += 3, k += 3) { out[k] = base + i; out[k + i1] = base + i + 1; out[k + i2] = base + i + 2; }
    this.n = k;
    if (top > this.top) this.top = top;
  }

  build() { return vehicleGeometry(this.buf, this.top >= 65535 ? this.idx : Uint16Array.from(this.idx)); }
}
