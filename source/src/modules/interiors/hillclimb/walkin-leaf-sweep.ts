import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { localOf, type Frame } from './walkin-leaf-near.ts';

export const TURN = (88 * Math.PI) / 180;
export const HEIGHTS = [0.35, 0.8, 1.3, 1.8];

export interface Swept { s0: number; s1: number; side: number }

export class Sweep {
  readonly inn: number[]; readonly out: number[];
  private leaves: Swept[]; private a: number; private half: number; private y0: number; private y1: number;
  private seg = [0, 0, 0, 0];
  constructor(leaves: Swept[], a: number, half: number, y0: number, y1: number) {
    this.leaves = leaves; this.a = a; this.half = half; this.y0 = y0; this.y1 = y1;
    this.inn = leaves.map(() => TURN); this.out = leaves.map(() => TURN);
  }

  hit(s: number, a: number) {
    const off = a - this.a, side = off < 0 ? -1 : 1, d = Math.abs(off) - this.half;
    if (d < 0.12) return;
    const lim = side < 0 ? this.inn : this.out;
    for (let l = 0; l < this.leaves.length; l++) {
      const L = this.leaves[l], w = L.s1 - L.s0, u = L.side < 0 ? s - L.s0 : L.s1 - s;
      if (u < 0.06 || u * u + d * d > (w - 0.03) * (w - 0.03)) continue;
      const th = Math.atan2(d, u) - Math.atan2(this.half + 0.03, Math.hypot(u, d));
      if (th < lim[l]) lim[l] = Math.max(0, th);
    }
  }

  line(s0: number, a0: number, s1: number, a1: number) {
    const n = Math.min(60, Math.ceil(Math.hypot(s1 - s0, a1 - a0) / 0.05));
    for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; this.hit(s0 + (s1 - s0) * t, a0 + (a1 - a0) * t); }
  }

  tri(p: ArrayLike<number>, k: number) {
    const lo = Math.min(p[k + 1], p[k + 4], p[k + 7]), hi = Math.max(p[k + 1], p[k + 4], p[k + 7]);
    if (hi < this.y0 + HEIGHTS[0] || lo > this.y0 + HEIGHTS[HEIGHTS.length - 1]) return;
    const g = this.seg;
    for (const h of HEIGHTS) {
      const Y = this.y0 + h;
      if (Y < lo || Y > hi || Y > this.y1 - 0.1) continue;
      let m = 0;
      for (let c = 0; c < 3 && m < 2; c++) {
        const A = k + c * 3, C = k + ((c + 1) % 3) * 3, da = p[A + 1] - Y, dc = p[C + 1] - Y;
        if ((da < 0) === (dc < 0)) continue;
        const u = da / (da - dc);
        g[m * 2] = p[A] + (p[C] - p[A]) * u; g[m * 2 + 1] = p[A + 2] + (p[C + 2] - p[A + 2]) * u; m++;
      }
      if (m === 2) this.line(g[0], g[1], g[2], g[3]);
    }
  }
}

export function* furniture(root: THREE.Object3D, f: Frame, sw: Sweep, s0: number, s1: number, a: number, r: number): Steps {
  const list: THREE.InstancedMesh[] = [];
  root.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh && m.count && m.geometry?.attributes.position?.array?.length && !m.userData.reorder) list.push(m); });
  const I = new THREE.Matrix4(), M = new THREE.Matrix4(), c = new THREE.Vector3(), v = new THREE.Vector3(), T = new Float64Array(9);
  let work = 0;
  for (const m of list) {
    const g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const P = g.attributes.position, ix = g.index?.array, n = ix ? ix.length : P.count;
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, I); M.multiplyMatrices(m.matrixWorld, I);
      c.copy(g.boundingSphere!.center).applyMatrix4(M);
      const R = g.boundingSphere!.radius * M.getMaxScaleOnAxis(), q = localOf(f, c.x, c.y, c.z);
      if (q[0] + R < s0 || q[0] - R > s1 || Math.abs(q[2] - a) > r + R || q[1] - R > 2 || q[1] + R < 0.3) continue;
      const step = n > 30000 ? 9 : 3;
      for (let t = 0; t + 2 < n; t += step) {
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(P, ix ? ix[t + k] : t + k).applyMatrix4(M);
          const dx = v.x - f.x, dz = v.z - f.z;
          T[k * 3] = dz * f.nx - dx * f.nz; T[k * 3 + 1] = v.y - f.y; T[k * 3 + 2] = dx * f.nx + dz * f.nz;
        }
        sw.tri(T, 0);
      }
      if ((work += n) > 30000) { work = 0; yield; }
    }
  }
}

interface V3 { x: number; y: number; z: number }
export type Cast = (from: V3, dir: V3, max: number) => number;

export function outward(f: Frame, leaves: Swept[], a: number, half: number, y0: number, cast: Cast, front = 0.3): number[] {
  const W = (s: number, y: number, k: number) => ({ x: f.x + f.nx * k - f.nz * s, y: f.y + y, z: f.z + f.nz * k + f.nx * s });
  return leaves.map((L) => {
    const w = L.s1 - L.s0, h = L.side < 0 ? L.s0 : L.s1, dir = -L.side, base = a + half;
    let lim = TURN;
    for (const y of [0.6, 1.4]) for (let deg = 15; deg <= 85; deg += 10) {
      const th = (deg * Math.PI) / 180;
      if (th >= lim) break;
      const us = Math.cos(th) * dir, ua = Math.sin(th), start = Math.max(0.2, (front + 0.05) / ua);
      if (start > w - 0.1) continue;
      const from = W(h + us * start, y0 + y, base + ua * start);
      const d = cast(from, { x: f.nx * ua - f.nz * us, y: 0, z: f.nz * ua + f.nx * us }, w - 0.05 - start);
      if (d < Infinity) { lim = Math.max(0, th - 0.12); break; }
    }
    return lim;
  });
}
