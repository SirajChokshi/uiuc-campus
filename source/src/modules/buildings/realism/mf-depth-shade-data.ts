import type { Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { Style, Win } from '../style.ts';

export const SUNK = 240;
export const HEADING = 32;

type DepthFor = (m: Model, w: Win) => number | undefined;
let depthFor: DepthFor | undefined;
const painted = new WeakMap<Win, number>();

export function matchDepths(f: DepthFor) { depthFor = f; }

export const depthShadeOn = () => depthFor !== undefined;

export function noteDepths(m: Model, s: Style) {
  if (!depthFor) return;
  for (const w of [s.win, s.ground?.win, s.top?.win]) {
    if (!w?.mode) continue;
    const d = depthFor(m, w);
    if (d !== undefined) painted.set(w, d);
  }
}

export const tableDepth = (w: Win) => painted.get(w) ?? w.recess;

interface Hollow { v0: number; v1: number; e: Edge; a: number; b: number; hi: number; lip: number }

export class Hollows {
  private list: Hollow[] = [];
  add(v0: number, v1: number, e: Edge, a: number, b: number, hi: number, lip: number) {
    if (v1 <= v0) return;
    this.forget(v0);
    this.list.push({ v0, v1, e, a, b, hi, lip });
  }
  forget(v: number) { while (this.list.length && this.list[this.list.length - 1].v0 >= v) this.list.pop(); }
  at(v: number): Hollow | undefined {
    let lo = 0, hi = this.list.length - 1;
    while (lo <= hi) {
      const k = (lo + hi) >> 1, h = this.list[k];
      if (v < h.v0) hi = k - 1; else if (v >= h.v1) lo = k + 1; else return h;
    }
    return undefined;
  }
}

export function writeHollow(h: Hollow, f: Float32Array, v0: number, v1: number, out: Int16Array, stride: number, fix: (m: number) => number) {
  const e = h.e, flip = e.tx * e.nz - e.tz * e.nx < 0, heading = fix(Math.atan2(e.nz, e.nx) * HEADING);
  for (let v = v0; v < v1; v++) {
    const p = v * 10, q = v * stride, x = f[p] - e.a[0], z = f[p + 2] - e.a[1];
    const s = x * e.tx + z * e.tz, o = x * e.nx + z * e.nz;
    const l = s - h.a, r = h.b - s;
    out[q + 1] = fix(h.lip - o);
    out[q + 2] = fix(flip ? r : l); out[q + 3] = fix(flip ? l : r);
    out[q + 4] = fix(Math.min(100, h.hi - f[p + 1]) - SUNK);
    out[q + 5] = heading;
  }
}
