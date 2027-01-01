import * as THREE from 'three/webgpu';
import { T, Loop, type N } from './tsl.ts';

export const BIN_LIGHTS = 24;

const BINS = 32, INNER = BINS - 2, SLACK = 0.05;

export const cullsLights = (renderer: THREE.WebGPURenderer): boolean => !!(renderer as N).backend?.isWebGPUBackend;

export function eachBit(mask: N, body: (i: N) => void) {
  const m = T.uint(mask).toVar('lightMask');
  Loop(m.notEqual(T.uint(0)), () => {
    const i = T.int(T.countTrailingZeros(m)).toVar();
    m.assign(m.bitAnd(m.sub(T.uint(1))));
    body(i);
  });
}

export class LightBins {
  static readonly ROWS = BINS + 2;
  private rows: THREE.Vector4[];
  private base: number;
  private lo = [0, 0, 0];
  private k = [0, 0, 0];
  private mask = new Uint32Array(BINS * 3);

  constructor(rows: THREE.Vector4[], base: number) { this.rows = rows; this.base = base; }

  fill(spheres: THREE.Vector4[], n: number) {
    const { rows, base, lo, k, mask } = this;
    if (!n) return;
    const from = rows[base], scale = rows[base + 1];
    for (let a = 0; a < 3; a++) {
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < n; i++) { const s = spheres[i], c = s.getComponent(a); min = Math.min(min, c - s.w - SLACK); max = Math.max(max, c + s.w + SLACK); }
      lo[a] = min; k[a] = INNER / (max - min);
    }
    from.set(lo[0], lo[1], lo[2], 0); scale.set(k[0], k[1], k[2], 0);
    mask.fill(0);
    for (let a = 0; a < 3; a++) {
      for (let i = 0; i < n; i++) {
        const s = spheres[i], c = s.getComponent(a) - lo[a], r = s.w + SLACK;
        const b0 = Math.max(1, Math.floor((c - r) * k[a]) + 1), b1 = Math.min(INNER, Math.floor((c + r) * k[a]) + 1);
        for (let b = b0; b <= b1; b++) mask[b * 3 + a] |= 1 << i;
      }
    }
    for (let b = 0; b < BINS; b++) rows[base + 2 + b].set(mask[b * 3], mask[b * 3 + 1], mask[b * 3 + 2], 0);
  }

  at(arr: N, p: N): N {
    const o = this.base;
    const q = p.sub(arr.element(T.int(o)).xyz).mul(arr.element(T.int(o + 1)).xyz).add(1).clamp(0, BINS - 1).toVar();
    const read = (c: 'x' | 'y' | 'z'): N => T.uint(arr.element(T.int(q[c]).add(T.int(o + 2)))[c]);
    return read('x').bitAnd(read('z')).bitAnd(read('y'));
  }
}
