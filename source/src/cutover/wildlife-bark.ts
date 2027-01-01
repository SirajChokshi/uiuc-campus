

import { DIRS, LEVELS, STEP_Y, Y0, type Bark } from '../modules/squirrels/bark.ts';

export const VERSION = 1, SCALE = 4096;
export interface Head { v: number; step: number; dirs: number; trees: number; models: { name: string; rows: number; clear: number }[] }

const NEAR = 1.5, CELL = 16;
const LEAST = 1.8;
const ROW = DIRS + 2;
const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

export class BakedTrunks {
  readonly count: number;
  private head: Head;
  private shapes: Int16Array[];
  private at: Int32Array;
  private m: Int16Array;
  private cells = new Map<number, number[]>();

  constructor(buf: ArrayBuffer) {
    const n = new DataView(buf).getUint32(0, true);
    const H = (this.head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head);
    if (H.v !== VERSION) throw new Error(`trunks version ${H.v}`);
    let o = (4 + n + 3) & ~3;
    this.shapes = H.models.map((q) => { const s = new Int16Array(buf, o, q.rows * (H.dirs + 2)); o += s.byteLength; return s; });
    o = (o + 3) & ~3;
    this.count = H.trees;
    this.at = new Int32Array(buf, o, H.trees * 3);
    this.m = new Int16Array(buf, o + this.at.byteLength, H.trees * 6);
    for (let i = 0; i < H.trees; i++) {
      const k = key(Math.floor(this.at[i * 3] / 100 / CELL), Math.floor(this.at[i * 3 + 2] / 100 / CELL)), l = this.cells.get(k);
      if (l) l.push(i); else this.cells.set(k, [i]);
    }
  }

  find(x: number, z: number) {
    let best = -1, d = NEAR;
    for (let i = Math.floor((x - NEAR) / CELL); i <= Math.floor((x + NEAR) / CELL); i++) for (let j = Math.floor((z - NEAR) / CELL); j <= Math.floor((z + NEAR) / CELL); j++) {
      for (const t of this.cells.get(key(i, j)) ?? []) { const g = Math.hypot(this.at[t * 3] / 100 - x, this.at[t * 3 + 2] / 100 - z); if (g < d) { d = g; best = t; } }
    }
    return best;
  }

  bark(t: { x: number; y: number; z: number }): Bark | undefined {
    const i = this.find(t.x, t.z);
    if (i < 0) return undefined;
    const { step, dirs } = this.head, M = this.m, q = i * 6, model = this.head.models[M[q]], S = this.shapes[M[q]], W = dirs + 2;
    const a = M[q + 1] / SCALE, b = M[q + 2] / SCALE, c = M[q + 3] / SCALE, d = M[q + 4] / SCALE, sy = M[q + 5] / SCALE, det = a * d - b * c;
    const ox = this.at[i * 3] / 100 - t.x, oy = this.at[i * 3 + 1] / 100 - t.y, oz = this.at[i * 3 + 2] / 100 - t.z;
    const f = new Float32Array(LEVELS * ROW);
    let n = 0;
    for (; n < LEVELS; n++) {
      const y = Math.max(0, (Y0 + n * STEP_Y - oy) / sy / step);
      if (y > model.rows - 1) break;
      const k = Math.min(model.rows - 2, Math.floor(y)), u = y - k;
      const get = (e: number) => (S[k * W + e] * (1 - u) + S[(k + 1) * W + e] * u) / 1000;
      const cx = get(0), cz = get(1), o = n * ROW;
      f[o] = ox + a * cx + b * cz; f[o + 1] = oz + c * cx + d * cz;
      for (let e = 0; e < DIRS; e++) {
        const ang = (e / DIRS) * Math.PI * 2, wx = Math.cos(ang), wz = Math.sin(ang);
        const lx = (d * wx - b * wz) / det, lz = (a * wz - c * wx) / det, len = Math.hypot(lx, lz);
        const g = ((((Math.atan2(lz, lx) / (Math.PI * 2)) % 1) + 1) % 1) * dirs, g0 = Math.floor(g) % dirs, g1 = (g0 + 1) % dirs, v = g - Math.floor(g);
        f[o + 2 + e] = (get(2 + g0) * (1 - v) + get(2 + g1) * v) / len;
      }
    }
    if (n < 2) return undefined;
    const end = Y0 + (n - 1) * STEP_Y;
    return { f, n, top: Math.min(end, Math.max(LEAST, model.clear * sy + oy)) };
  }
}
