import type { Prop } from '../../../../../core/data.ts';
import type { Sites } from '../../../sites.ts';

const CELL = 24;
export const FLAT = /^(crossing|level_crossing|manhole|power_line|parking_entrance|mural|signal|drain|grate|marking)$/;

export const stands = (p: Prop) => !!p?.at && (p.kind === 'tree' || (!/crossing/.test(p.kind) && !FLAT.test(p.kind) && !(p.points && p.points.length > 1)));

export class PropGrid {
  readonly props: readonly Prop[];
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private start: Int32Array;
  private ids: Int32Array;

  constructor(props: readonly Prop[]) {
    this.props = props;
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity, n = 0;
    const keep = new Int32Array(props.length);
    for (let k = 0; k < props.length; k++) {
      const p = props[k];
      if (!stands(p)) continue;
      const i = Math.floor(p.at[0] / CELL), j = Math.floor(p.at[1] / CELL);
      if (!Number.isFinite(i) || !Number.isFinite(j)) continue;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      keep[n++] = k;
    }
    if (!n) { this.start = new Int32Array(1); this.ids = new Int32Array(0); return; }
    this.i0 = i0; this.j0 = j0; this.w = i1 - i0 + 1; this.h = j1 - j0 + 1;
    const cell = (k: number) => (Math.floor(props[k].at[0] / CELL) - i0) * this.h + Math.floor(props[k].at[1] / CELL) - j0;
    const start = (this.start = new Int32Array(this.w * this.h + 1)), ids = (this.ids = new Int32Array(n));
    for (let q = 0; q < n; q++) start[cell(keep[q]) + 1]++;
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    const fill = start.slice(0, -1);
    for (let q = 0; q < n; q++) ids[fill[cell(keep[q])]++] = keep[q];
  }

  each(x: number, z: number, r: number, fn: (p: Prop) => void) {
    const a0 = Math.max(0, Math.floor((x - r) / CELL) - this.i0), a1 = Math.min(this.w - 1, Math.floor((x + r) / CELL) - this.i0);
    const b0 = Math.max(0, Math.floor((z - r) / CELL) - this.j0), b1 = Math.min(this.h - 1, Math.floor((z + r) / CELL) - this.j0);
    for (let a = a0; a <= a1; a++) {
      if (b0 > b1) return;
      const end = this.start[a * this.h + b1 + 1];
      for (let q = this.start[a * this.h + b0]; q < end; q++) fn(this.props[this.ids[q]]);
    }
  }
}

const grids = new WeakMap<Sites, PropGrid>();
export function gridOf(sites: Sites): PropGrid {
  let g = grids.get(sites);
  if (!g) grids.set(sites, (g = new PropGrid(sites.data.props ?? [])));
  return g;
}

export class Recent<K, V> {
  private m = new Map<K, V>();
  private most: number;
  constructor(most: number) { this.most = most; }
  get size() { return this.m.size; }
  get(k: K): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) { this.m.delete(k); this.m.set(k, v); }
    return v;
  }
  set(k: K, v: V) {
    this.m.delete(k); this.m.set(k, v);
    if (this.m.size > this.most) this.m.delete(this.m.keys().next().value as K);
    return v;
  }
}
