import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, clamp, rArea, rectOf, type Rect } from '../geom.ts';

export interface Lot { poly: Polygon; box: Rect;   cost: number;   whole?: boolean }
export interface Start { at: XZ; dir: number; cost: number; from: number }
export interface Route { pts: XZ[]; rects: Rect[]; start: Start; to: number;   meet: XZ; len: number; cost: number }

export const DIRS: XZ[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TURN = 7, LONGEST = 32;

export class Floor {
  g: Grid; lot: Int32Array; lots: Lot[];
  private bad: Int32Array; private sum: Float64Array;
  constructor(lots: Lot[], keep: Rect[]) {
    this.lots = lots;
    const box = rectOf(lots.flatMap((l) => l.poly[0]));
    const g = (this.g = new Grid(box, clamp(Math.sqrt(rArea(box) / 120000), 0.15, 0.4), 4));
    this.lot = new Int32Array(g.n).fill(-1);
    lots.map((l, i) => i).sort((a, b) => rArea(lots[b].box) - rArea(lots[a].box)).forEach((i) => g.fill(lots[i].poly, (k) => (this.lot[k] = i)));
    const S = g.w + 1, shut = new Uint8Array(g.n);
    for (const r of keep) g.forRect(r, (k) => (shut[k] = 1));
    this.bad = new Int32Array(S * (g.h + 1)); this.sum = new Float64Array(S * (g.h + 1));
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) {
      const k = j * g.w + i, c = this.lot[k] < 0 || shut[k] ? Infinity : lots[this.lot[k]].cost, o = (j + 1) * S + i + 1;
      this.bad[o] = (c === Infinity ? 1 : 0) + this.bad[o - 1] + this.bad[o - S] - this.bad[o - S - 1];
      this.sum[o] = (c === Infinity ? 0 : c) + this.sum[o - 1] + this.sum[o - S] - this.sum[o - S - 1];
    }
  }
  at(x: number, z: number) { const k = this.g.idx(x, z); return k < 0 ? -1 : this.lot[k]; }
  cost(r: Rect, slack = 0) {
    const g = this.g, S = g.w + 1, e = g.cell * 0.75;
    const i0 = Math.max(0, Math.ceil((r.x0 + e - g.x0) / g.cell - 0.5)), i1 = Math.min(g.w, Math.floor((r.x1 - e - g.x0) / g.cell - 0.5) + 1);
    const j0 = Math.max(0, Math.ceil((r.z0 + e - g.z0) / g.cell - 0.5)), j1 = Math.min(g.h, Math.floor((r.z1 - e - g.z0) / g.cell - 0.5) + 1);
    if (i1 <= i0 || j1 <= j0) return Infinity;
    const get = (a: ArrayLike<number>) => a[j1 * S + i1] - a[j0 * S + i1] - a[j1 * S + i0] + a[j0 * S + i0];
    const n = (i1 - i0) * (j1 - j0), b = get(this.bad);
    return b > n * slack || b === n ? Infinity : get(this.sum) / (n - b);
  }
}

function lines(lots: Lot[], ax: 0 | 1, h: number, given: number[]) {
  const out: number[] = [];
  const add = (v: number, gap: number) => { if (!out.some((o) => Math.abs(o - v) < gap)) out.push(v); };
  for (const v of given) add(v, 0.05);
  const seen = new Set<number>();
  for (const l of lots) {
    const r = l.poly[0];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      if (Math.abs(a[ax] - b[ax]) > 0.05 || Math.abs(a[1 - ax] - b[1 - ax]) < 1.2) continue;
      seen.add(Math.round(a[ax] * 100) / 100);
    }
  }
  for (const c of seen) { add(c + h, 0.3); add(c - h, 0.3); }
  for (const l of lots) {
    const lo = ax ? l.box.z0 : l.box.x0, hi = ax ? l.box.z1 : l.box.x1;
    if (hi - lo >= 2 * h - 0.1 && hi - lo < 2 * h + 2.5) add((lo + hi) / 2, 0.3);
    for (let v = lo + h + 3; v < hi - h - 2; v += 3) if (l.cost < Infinity) add(v, 2);
  }
  return out.sort((a, b) => a - b);
}

const square = (x: number, z: number, h: number): Rect => ({ x0: x - h, z0: z - h, x1: x + h, z1: z + h });
const span = (a: XZ, b: XZ, h: number, along = h): Rect => {
  const flat = Math.abs(a[1] - b[1]) < 1e-6, ex = flat ? along : h, ez = flat ? h : along;
  return { x0: Math.min(a[0], b[0]) - ex, z0: Math.min(a[1], b[1]) - ez, x1: Math.max(a[0], b[0]) + ex, z1: Math.max(a[1], b[1]) + ez };
};

export function route(F: Floor, starts: Start[], goal: (lot: number) => number, width: number, mouth: boolean): Route | null {
  const h = width / 2;
  if (!starts.length) return null;
  const xs = lines(F.lots, 0, h, starts.map((s) => s.at[0] + DIRS[s.dir][0] * h)), zs = lines(F.lots, 1, h, starts.map((s) => s.at[1] + DIRS[s.dir][1] * h));
  const W = xs.length, H = zs.length, N = W * H;
  const near = (l: number[], v: number) => { let b = 0; for (let i = 1; i < l.length; i++) if (Math.abs(l[i] - v) < Math.abs(l[b] - v)) b = i; return b; };
  const node = new Float64Array(N).fill(NaN);
  const here = (n: number) => {
    if (Number.isNaN(node[n])) {
      const x = xs[n % W], z = zs[(n / W) | 0];
      let c = F.cost(square(x, z, h));
      if (c < Infinity) {
        const me = F.at(x, z), o = h + 0.5;
        const flush = DIRS.some(([dx, dz]) => F.at(x + dx * o, z + dz * o) !== me);
        if (!flush) c += me >= 0 && F.lots[me].whole ? 3 : 0.8;
      }
      node[n] = c;
    }
    return node[n];
  };
  const ends = new Map<number, { to: number; dir: number; cost: number } | null>();
  const end = (n: number) => {
    let e = ends.get(n);
    if (e !== undefined) return e;
    e = null;
    const x = xs[n % W], z = zs[(n / W) | 0];
    for (let d = 0; d < 4; d++) {
      const [dx, dz] = DIRS[d], o = h + 0.35, s = Math.min(0.7, h - 0.15);
      const to = F.at(x + dx * o, z + dz * o);
      if (to < 0) continue;
      const c = goal(to);
      if (c === Infinity || F.at(x + dx * o - dz * s, z + dz * o + dx * s) !== to || F.at(x + dx * o + dz * s, z + dz * o - dx * s) !== to) continue;
      if (!e || c < e.cost) e = { to, dir: d, cost: c };
    }
    ends.set(n, e);
    return e;
  };

  const dist = new Float64Array(N * 4).fill(Infinity), prev = new Int32Array(N * 4).fill(-1), run = new Float32Array(N * 4), leg = new Float32Array(N * 4), bends = new Uint8Array(N * 4);
  const origin = new Map<number, Start>();
  const heap: [number, number][] = [];
  const push = (c: number, s: number) => {
    let i = heap.push([c, s]) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= c) break; heap[i] = heap[p]; i = p; }
    heap[i] = [c, s];
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= heap.length) break;
        if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
        if (heap[k][0] >= last[0]) break;
        heap[i] = heap[k]; i = k;
      }
      heap[i] = last;
    }
    return top;
  };
  for (const s of starts) {
    const [dx, dz] = DIRS[s.dir], i = near(xs, s.at[0] + dx * h), j = near(zs, s.at[1] + dz * h), n = j * W + i;
    const c = F.cost(square(xs[i], zs[j], h), mouth ? 0.3 : 0);
    if (c === Infinity) continue;
    const k = n * 4 + s.dir, v = s.cost + c * width;
    if (v < dist[k]) { dist[k] = v; run[k] = leg[k] = h; origin.set(k, s); push(v, k); }
  }
  let best = -1, low = Infinity;
  while (heap.length) {
    const [c, k] = pop();
    if (c > dist[k]) continue;
    if (c >= low) break;
    const n = k >> 2, d = k & 3, i = n % W, j = (n / W) | 0;
    const e = end(n);
    if (e && e.dir !== (d ^ 1) && (!bends[k] || leg[k] >= width * 0.75)) {
      const v = c + e.cost + (e.dir === d ? 0 : 2.5);
      if (v < low) { low = v; best = k; }
    }
    for (let t = 0; t < 4; t++) {
      if (t === (d ^ 1)) continue;
      const turn = t !== d;
      if (turn && (bends[k] >= 2 || leg[k] < (bends[k] ? width : mouth ? 2.2 : width * 0.6))) continue;
      const [dx, dz] = DIRS[t], a = i + dx, b = j + dz;
      if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const m = b * W + a, step = Math.abs(xs[a] - xs[i]) + Math.abs(zs[b] - zs[j]);
      if (run[k] + step > LONGEST) continue;
      const w = here(m);
      if (w === Infinity) continue;
      if (step > 1 && F.cost(span([xs[i], zs[j]], [xs[a], zs[b]], h, 0)) === Infinity) continue;
      const q = m * 4 + t, v = c + step * w + (turn ? TURN : 0);
      if (v >= dist[q]) continue;
      dist[q] = v; prev[q] = k; run[q] = run[k] + step; leg[q] = turn ? step : leg[k] + step; bends[q] = bends[k] + (turn ? 1 : 0);
      push(v, q);
    }
  }
  if (best < 0) return null;
  const P = (k: number): XZ => [xs[(k >> 2) % W], zs[((k >> 2) / W) | 0]];
  const pts: XZ[] = [P(best)];
  let k = best;
  while (prev[k] >= 0) { const p = prev[k]; if ((p & 3) !== (k & 3)) pts.push(P(p)); k = p; }
  const start = origin.get(k)!, first = P(k), [dx, dz] = DIRS[start.dir];
  if (k !== best && (pts.length === 1 || pts[pts.length - 1][0] !== first[0] || pts[pts.length - 1][1] !== first[1])) pts.push(first);
  pts.reverse();
  const e = end(best >> 2)!, last = P(best), [ex, ez] = DIRS[e.dir];
  const rects: Rect[] = [];
  if (pts.length === 1) rects.push(square(first[0], first[1], h));
  for (let i = 0; i + 1 < pts.length; i++) rects.push(span(pts[i], pts[i + 1], h));
  const back = (mouth ? 2.5 : 0) + Math.max(0, (first[0] - start.at[0]) * dx + (first[1] - start.at[1]) * dz - h);
  const r0 = rects[0];
  if (dx > 0) r0.x0 -= back; else if (dx < 0) r0.x1 += back; else if (dz > 0) r0.z0 -= back; else r0.z1 += back;
  return { pts, rects, start, to: e.to, meet: [last[0] + ex * h, last[1] + ez * h], len: run[best] + h, cost: low };
}
