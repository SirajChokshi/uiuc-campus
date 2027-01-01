import type { Grid } from '../geom.ts';

export class Cells {
  readonly w: number; readonly h: number; readonly cell: number; readonly x0: number; readonly z0: number;
  readonly room: Int32Array;
  readonly xs: Float64Array; readonly zs: Float64Array;
  readonly box: Int32Array;
  i0 = 0; j0 = 0; i1 = -1; j1 = -1;

  constructor(G: Grid, room: Int32Array, rooms: number) {
    const { w, h, cell, x0, z0 } = G;
    this.w = w; this.h = h; this.cell = cell; this.x0 = x0; this.z0 = z0; this.room = room;
    this.xs = new Float64Array(w); this.zs = new Float64Array(h);
    for (let i = 0; i < w; i++) this.xs[i] = x0 + (i + 0.5) * cell;
    for (let j = 0; j < h; j++) this.zs[j] = z0 + (j + 0.5) * cell;
    const box = (this.box = new Int32Array(rooms * 4));
    for (let r = 0; r < rooms; r++) { box[r * 4] = w; box[r * 4 + 1] = h; box[r * 4 + 2] = -1; box[r * 4 + 3] = -1; }
    for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) {
      const r = room[k];
      if (r < 0) continue;
      const b = r * 4;
      if (i < box[b]) box[b] = i;
      if (i > box[b + 2]) box[b + 2] = i;
      if (j < box[b + 1]) box[b + 1] = j;
      box[b + 3] = j;
    }
  }

  clip(ax: number, az: number, bx: number, bz: number, r = -1) {
    const c = this.cell;
    let i0 = Math.max(0, Math.floor((ax - this.x0) / c)), i1 = Math.min(this.w - 1, Math.floor((bx - this.x0) / c));
    let j0 = Math.max(0, Math.floor((az - this.z0) / c)), j1 = Math.min(this.h - 1, Math.floor((bz - this.z0) / c));
    if (r >= 0) {
      const b = this.box, o = r * 4;
      if (b[o] > i0) i0 = b[o];
      if (b[o + 1] > j0) j0 = b[o + 1];
      if (b[o + 2] < i1) i1 = b[o + 2];
      if (b[o + 3] < j1) j1 = b[o + 3];
    }
    this.i0 = i0; this.j0 = j0; this.i1 = i1; this.j1 = j1;
    return i0 <= i1 && j0 <= j1;
  }
}

const known = new WeakMap<Int32Array, Cells>();
export function cellsOf(G: Grid, room: Int32Array, rooms: number): Cells {
  let c = known.get(room);
  if (!c || c.box.length < rooms * 4) known.set(room, (c = new Cells(G, room, rooms)));
  return c;
}

const BANDS = 256;
const NEED = Float64Array.from({ length: BANDS + 1 }, (_, b) => (b >= BANDS - 1 ? Infinity : -Math.log(1 - (b + 1) / BANDS)));

export function reaches(s: number, d2: number, lift: number, scale: number) {
  const e = NEED[s >= 1 ? BANDS : s > 0 ? (s * BANDS) | 0 : 0] + lift;
  if (e < -0.001) return false;
  const d = (e > 0 ? e : 0) * scale * 1.001 + 1e-6;
  return d2 <= d * d;
}
