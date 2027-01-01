
import type { Box, Hole } from './walkin-portal-fit.ts';
import { SOLID, median, type Soup } from './walkin-portal-scan.ts';

const GAP = 0.3, PAST = 3;

export interface Fill {
  s0: number; s1: number;
  front: number; back: number;
  floor: number; ceil: number; y0: number; y1: number;
  ends: [boolean, boolean];
}

interface Face { p: number[][]; n: number[] }
const q = (n: number[], ...p: number[][]): Face => ({ n, p });
const has = (v: number) => v === v;

export class Levels {
  private t: number[] = [];
  constructor(S: Soup) {
    const T = S.t;
    for (let i = 0; i < S.n; i++) {
      if (S.kind[i] !== SOLID) continue;
      const o = i * 9, da = T[o + 3] - T[o], ds = T[o + 4] - T[o + 1], dy = T[o + 5] - T[o + 2], ea = T[o + 6] - T[o], es = T[o + 7] - T[o + 1], ey = T[o + 8] - T[o + 2];
      const det = da * es - ea * ds;
      if (Math.abs(det) < 0.01 || Math.abs(det) < 0.9 * Math.hypot(ds * ey - dy * es, dy * ea - da * ey, det)) continue;
      for (let k = 0; k < 9; k++) this.t.push(T[o + k]);
    }
  }
  over(a: number, s: number, lo: number, hi: number): number[] {
    const T = this.t, out: number[] = [];
    for (let o = 0; o < T.length; o += 9) {
      const a0 = T[o], s0 = T[o + 1], da = T[o + 3] - a0, ds = T[o + 4] - s0, ea = T[o + 6] - a0, es = T[o + 7] - s0, det = da * es - ea * ds;
      const u = ((a - a0) * es - ea * (s - s0)) / det, v = (da * (s - s0) - (a - a0) * ds) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = T[o + 2] + u * (T[o + 5] - T[o + 2]) + v * (T[o + 8] - T[o + 2]);
      if (y >= lo && y <= hi) out.push(y);
    }
    return out;
  }
}

export function roomAt(L: Levels, back: number, s0: number, s1: number, y0: number) {
  const fl: number[] = [], ce: number[] = [];
  for (const k of [0.25, 0.5, 0.75]) for (const d of [0.4, 0.9]) {
    const s = s0 + (s1 - s0) * k, a = back - d;
    const f = L.over(a, s, y0 - 0.3, y0 + 0.3), c = L.over(a, s, y0 + 2.2, y0 + 8);
    if (f.length) fl.push(Math.min(...f));
    if (c.length) ce.push(Math.max(...c));
  }
  return { floor: fl.length ? median(fl) : y0, ceil: ce.length >= 2 ? median(ce) : NaN };
}

export interface Run { s0: number; s1: number; back: number; y0: number; y1: number }

export function fillsOf(runs: readonly Run[], front: number, door: Hole, way: Box, L: Levels, roomy?: (a: number, s: number) => boolean): Fill[] {
  const out: Fill[] = [];
  const list = [...runs].sort((p, r) => p.s0 - r.s0);
  list.forEach((R, n) => {
    if (front - R.back < GAP || R.s1 - R.s0 < 0.3) return;
    const { floor, ceil } = roomAt(L, R.back, R.s0, R.s1, way.y0);
    const top = has(ceil) ? ceil : Math.max(R.y1 + 0.1, door.y1 + 0.3);
    const F: Fill = { s0: R.s0, s1: R.s1, front, back: R.back, floor, ceil: top, y0: R.y0, y1: R.y1, ends: [false, false] };
    for (const k of [0, 1] as const) {
      const dir = k ? 1 : -1, e = k ? R.s1 : R.s0, next = list[n + dir];
      const toDoor = dir > 0 ? door.s0 - e : e - door.s1;
      const stop = next ? (dir > 0 ? next.s0 - e : e - next.s1) : Infinity;
      let reach: number;
      if (toDoor > -0.05 && toDoor < Math.min(stop, 1.3)) reach = toDoor;
      else if (stop < 1.3) reach = stop / 2;
      else {
        reach = 0;
        while (reach < PAST && (!roomy || roomy(R.back - 0.5, e + dir * (reach + 0.25)))) reach += 0.25;
        if (reach < PAST) F.ends[k] = true;
      }
      if (k) F.s1 = e + reach; else F.s0 = e - reach;
    }
    out.push(F);
  });
  return out;
}

export function fillFaces(fills: readonly Fill[], door: Hole, slope?: number): { floor: Face[]; walls: Face[]; roof: Face[] } {
  const floor: Face[] = [], walls: Face[] = [], roof: Face[] = [];
  for (const F of fills) {
    const a0 = F.back - 0.5, a1 = F.front + 0.04, b = F.floor - 0.006, c = F.ceil + 0.006;
    const joined = slope !== undefined && door.front - door.back > 0.01 && Math.abs(slope - F.floor) < 0.6 && (Math.abs(F.s1 - door.s0) < 0.05 || Math.abs(F.s0 - door.s1) < 0.05);
    const f = joined ? slope! - 0.002 : b, m = joined ? door.back : a0;
    if (m > a0) floor.push(q([0, 1, 0], [F.s0, b, a0], [F.s1, b, a0], [F.s1, b, m], [F.s0, b, m]));
    floor.push(q([0, 1, 0], [F.s0, b, m], [F.s1, b, m], [F.s1, f, F.front], [F.s0, f, F.front]));
    floor.push(q([0, 1, 0], [F.s0, f, F.front], [F.s1, f, F.front], [F.s1, f, a1], [F.s0, f, a1]));
    if (F.y1 < F.ceil + 0.1) roof.push(q([0, -1, 0], [F.s0, c, a0], [F.s1, c, a0], [F.s1, c, a1], [F.s0, c, a1]));
    const low = Math.min(b, f) - 0.01;
    if (F.ends[0]) walls.push(q([1, 0, 0], [F.s0, low, a0], [F.s0, low, a1], [F.s0, c, a1], [F.s0, c, a0]));
    if (F.ends[1]) walls.push(q([-1, 0, 0], [F.s1, low, a0], [F.s1, low, a1], [F.s1, c, a1], [F.s1, c, a0]));
  }
  return { floor, walls, roof };
}
