import type { Any } from './api.ts';
import { ROW, coverOf, type Cover, type Opening } from './door-geom.ts';



const REACH = 1.2;
const BEHIND = 3;

interface Gate { nx: number; nz: number; a: number; cut: number; within: boolean; back: number; box: Cover }

const g: Opening = { x: 0, y: 0, z: 0, nx: 0, nz: 1, hw: 1, hh: 1 };

export class Gates {
  private list: Gate[] = [];
  private n = 0;
  private W: ArrayLike<number> = [];
  private V: ArrayLike<number> = [];
  private P: ArrayLike<number> = [];

  set(table: ArrayLike<number>, count: number, W: ArrayLike<number>, V: ArrayLike<number>, P: ArrayLike<number>, near: number) {
    this.W = W; this.V = V; this.P = P; this.n = 0;
    for (let i = 0; i < count; i++) {
      const k = i * ROW, ex = table[k], ey = table[k + 1], ez = table[k + 2], nx = table[k + 4], nz = table[k + 5];
      g.x = W[12] - ex; g.y = W[13] - ey; g.z = W[14] - ez; g.hw = table[k + 3]; g.nx = nx; g.nz = nz; g.hh = table[k + 6];
      const deep = table[k + 7], a = ex * nx + ez * nz, s = ez * nx - ex * nz;
      const within = a <= 0.05 && a > -deep - 0.1 && Math.abs(s) < g.hw + 0.1 && Math.abs(ey) < g.hh + 0.1;
      const q = (this.list[this.n] ??= { nx: 0, nz: 0, a: 0, cut: 0, within: false, back: 0, box: [0, 0, 0, 0] });
      q.nx = nx; q.nz = nz; q.a = a; q.cut = table[k + 8]; q.within = within; q.back = -deep - BEHIND - REACH;
      if (within || a < near * 3) { q.box[0] = q.box[1] = -1; q.box[2] = q.box[3] = 1; }
      else if (!coverOf(g, V, P, near, q.box)) continue;
      this.n++;
    }
  }

  hides(x: number, y: number, z: number): boolean {
    const { W, V, P } = this, cy = y + 0.9, dx = x - W[12], dz = z - W[14];
    for (let i = 0; i < this.n; i++) {
      const q = this.list[i], a = q.a + dx * q.nx + dz * q.nz;
      if (a < q.back || (!q.within && a - REACH > q.cut)) continue;
      const d = -(V[2] * x + V[6] * cy + V[10] * z + V[14]);
      if (d < -REACH) continue;
      if (d < REACH * 1.5) return true;
      const u = ((V[0] * x + V[4] * cy + V[8] * z + V[12]) * P[0]) / d - P[8], v = ((V[1] * x + V[5] * cy + V[9] * z + V[13]) * P[5]) / d - P[9];
      const ru = (REACH * 1.5 * Math.abs(P[0])) / d, rv = (REACH * 1.5 * Math.abs(P[5])) / d, b = q.box;
      if (u + ru > b[0] && u - ru < b[2] && v + rv > b[1] && v - rv < b[3]) return true;
    }
    return false;
  }

  needs(root: Any, crowds: Any): boolean {
    if (!this.n) return false;
    if (root.name === 'character') { const e = root.matrixWorld.elements; return this.hides(e[12], e[13], e[14]); }
    if (root.name !== 'crowd' || root.isMesh) return true;
    const poses = crowds?.root === root ? crowds.mass?.poses : null;
    if (crowds?.root === root && !(poses?.data && poses.stride > 0)) return true;
    for (const o of root.children as Any[]) {
      if (!o.visible) continue;
      if (!o.isMesh) {
        if (poses) return true;
        const e = o.matrixWorld.elements;
        if (this.hides(e[12], e[13], e[14])) return true;
        continue;
      }
      const geo = o.geometry, n = geo?.instanceCount ?? 0;
      if (o.material?.transparent || (geo?.isInstancedBufferGeometry && !n)) continue;
      const A = poses && geo?.attributes?.aCrowd?.array;
      if (!A) return true;
      for (let i = 0; i < n; i++) {
        const k = A[i * 4 + 1] * poses.stride, D = poses.data;
        if (this.hides(D[k + 4], D[k + 5] - 0.9, D[k + 6])) return true;
      }
    }
    return false;
  }
}
