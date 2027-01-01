import type * as THREE from 'three/webgpu';
import { shin, thigh, type Rig } from '../rig.ts';

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function centreKnees(geos: THREE.BufferGeometry[], rig: Rig): number {
  let moved = 0;
  for (const g of geos) {
    const A = g.attributes, P = A.position?.array as Float32Array, B = A.aBones?.array as Float32Array, W = A.aWeights?.array as Float32Array;
    if (!P || !B || !W) continue;
    const drape = A.aDrape?.array;
    for (let i = 0, n = P.length / 3; i < n; i++) {
      const x = P[i * 3], s = x < 0 ? 0 : 1, up = thigh(s), down = shin(s), J = rig.rest[down], y = P[i * 3 + 1] - J.y;
      if (y > 0.25 || y < -0.25 || Math.hypot(x - J.x, P[i * 3 + 2] - J.z) > 0.2) continue;
      if (drape && drape[i * 4 + 2] > 0) continue;
      let a = -1, b = -1, free = -1, wa = 0, wb = 0;
      for (let c = i * 4; c < i * 4 + 4; c++) {
        if (W[c] <= 0) { if (free < 0) free = c; } else if (B[c] === up) { a = c; wa = W[c]; } else if (B[c] === down) { b = c; wb = W[c]; }
      }
      const sum = wa + wb;
      if (sum < 0.9 || (a < 0 && b < 0)) continue;
      const k = sm(0.25, 0.15, Math.abs(y)), was = wb / sum, f = was + (sm(0.08, -0.08, y) - was) * k;
      if (Math.abs(f - was) < 1e-3) continue;
      if (a < 0) { if (free < 0) continue; a = free; B[a] = up; }
      if (b < 0) { if (free < 0) continue; b = free; B[b] = down; }
      W[a] = sum * (1 - f); W[b] = sum * f;
      moved++;
    }
  }
  return moved;
}
