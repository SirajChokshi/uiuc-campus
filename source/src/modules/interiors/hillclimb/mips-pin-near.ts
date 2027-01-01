
import type * as THREE from 'three/webgpu';
import { runsOf, type Run, type Runs } from '../../../core/hillclimb/mips-pin-runs.ts';
import type { Rect } from '../geom.ts';

const NONE: number[] = [];

export class NearTriangles {
  private of: () => Runs;
  private box: Rect;
  private known = new WeakMap<Run, number[]>();
  private out: number[] = [];

  static of(mesh: THREE.Object3D, box: Rect) { const of = runsOf.get(mesh); return of ? new NearTriangles(of, box) : null; }
  private constructor(of: () => Runs, box: Rect) { this.of = of; this.box = box; }

  forget() { this.known = new WeakMap(); }

  find(I: ArrayLike<number>, P: Float32Array, to: number, kept: Iterable<number>): readonly number[] | null {
    const { index, runs, count } = this.of();
    if (index !== I || to !== count) return null;
    const B = this.box, out = this.out;
    out.length = 0;
    let at = 0;
    for (let i = 0; i < runs.length && at < to; i++) {
      const r = runs[i], { min, max } = r.box;
      if (r.idx.length % 3) return null;
      if (!(max.x < B.x0 || min.x > B.x1 || max.z < B.z0 || min.z > B.z1)) {
        let list = this.known.get(r);
        if (!list) this.known.set(r, (list = this.reach(r.idx, P)));
        for (let j = 0; j < list.length; j++) out.push(at + list[j]);
      }
      at += r.idx.length;
    }
    if (at !== to) return null;
    for (const o of kept) if (o < to && !holds(out, o)) return null;
    return out;
  }

  private reach(I: Uint32Array, P: Float32Array) {
    const { x0, z0, x1, z1 } = this.box, list: number[] = [];
    for (let o = 0; o < I.length; o += 3) {
      const a = I[o] * 3, b = I[o + 1] * 3, c = I[o + 2] * 3;
      const ax = P[a], bx = P[b], cx = P[c], az = P[a + 2], bz = P[b + 2], cz = P[c + 2];
      if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1) || (az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)) continue;
      list.push(o);
    }
    return list.length ? list : NONE;
  }
}

function holds(sorted: readonly number[], o: number) {
  let lo = 0, hi = sorted.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m] === o) return true;
    if (sorted[m] < o) lo = m + 1; else hi = m - 1;
  }
  return false;
}
