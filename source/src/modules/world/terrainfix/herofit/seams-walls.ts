import type { MeshData } from '../../mesh.ts';

export const SKIRT = 9;
const INSET = 0.003;
const TOP = 124, FOOT = 100;

export class Skirts {
  private by = new Map<string, number[]>();
  private size: number;
  constructor(all: ArrayLike<number>, size: number) {
    this.size = size;
    for (let k = 0; k + SKIRT <= all.length; k += SKIRT) {
      const c = `${Math.floor((all[k] + all[k + 3]) / 2 / size)},${Math.floor((all[k + 2] + all[k + 5]) / 2 / size)}`;
      let l = this.by.get(c);
      if (!l) this.by.set(c, (l = []));
      for (let o = 0; o < SKIRT; o++) l.push(all[k + o]);
    }
  }
  draw(m: MeshData, x: number, z: number) {
    const l = this.by.get(`${Math.round(x / this.size)},${Math.round(z / this.size)}`);
    if (!l) return;
    const n = l.length / SKIRT, v0 = m.pos.length / 3, i0 = m.idx.length;
    const grow = <A extends Float32Array | Int8Array | Uint8Array | Uint32Array>(a: A, more: number) => { const b = new (a.constructor as new (n: number) => A)(a.length + more); b.set(a); return b; };
    const pos = (m.pos = grow(m.pos, n * 12)), nor = (m.nor = grow(m.nor, n * 12)), uv = (m.uv = grow(m.uv, n * 8)), col = (m.col = grow(m.col, n * 16)), idx = (m.idx = grow(m.idx, n * 6));
    for (let s = 0; s < n; s++) {
      const k = s * SKIRT, dx = l[k + 3] - l[k], dz = l[k + 5] - l[k + 2], len = Math.hypot(dx, dz) || 1, nx = dz / len, nz = -dx / len;
      const u0 = ((l[k] * dx + l[k + 2] * dz) / len) % 64, v = v0 + s * 4, reach = l[k + 8], lean = reach > 0 ? Math.atan2(reach, Math.max(0.01, l[k + 1] - l[k + 6])) : 0.35;
      for (let c = 0; c < 4; c++) {
        const end = c === 1 || c === 2 ? 3 : 0, up = c >= 2, y = up ? l[k + end + 1] : l[k + 6], w = v + c, g = up || reach > 0 ? TOP : FOOT, o = (up ? 0 : reach) - INSET;
        pos[w * 3] = l[k + end] + nx * o; pos[w * 3 + 1] = y; pos[w * 3 + 2] = l[k + end + 2] + nz * o;
        nor[w * 3] = nx * Math.cos(lean) * 127; nor[w * 3 + 1] = Math.sin(lean) * 127; nor[w * 3 + 2] = nz * Math.cos(lean) * 127;
        uv[w * 2] = u0 + (end ? len : 0); uv[w * 2 + 1] = y;
        col[w * 4] = col[w * 4 + 1] = col[w * 4 + 2] = g; col[w * 4 + 3] = l[k + 7] * 8;
      }
      idx.set([v, v + 3, v + 2, v, v + 2, v + 1], i0 + s * 6);
    }
  }
}
