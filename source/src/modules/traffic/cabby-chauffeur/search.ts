import { loops } from '../behavior/slips.ts';
import { CAR, type Edge, type LaneGraph, type Move } from '../graph.ts';
import { delay, span } from './pace.ts';

export const drivable = (e: Edge) => (e.cls & CAR) !== 0 && e.lanes.length > 0;
export const moveTo = (e: Edge, f: Edge): Move | undefined => { for (const m of e.moves) if (m.to === f) return m; return undefined; };

const rate = (e: Edge) => span(e, 1) * (e.rank < 2 ? 2.5 : e.roam & CAR ? 1 : 1.6);

class Heap {
  k: number[] = []; v: number[] = [];
  get size() { return this.k.length; }
  top() { return this.k.length ? this.k[0] : Infinity; }
  push(k: number, v: number) {
    const K = this.k, V = this.v;
    let i = K.length;
    K.push(k); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p]; V[i] = V[p]; i = p;
    }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v, top = V[0], k = K.pop()!, v = V.pop()!, n = K.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= k) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = k; V[i] = v;
    }
    return top;
  }
}

export interface Root { e: Edge; s: number; cost: number }
export interface Goal { e: Edge; s: number; cost: number }
export interface Found<G extends Goal> { root: number; goal: G; edges: Edge[]; cost: number }

const lenOf = (e: Edge) => e.lanes[0].len;
const full = (e: Edge) => e.center.len;

function step(e: Edge, m: Move) {
  return delay(e, m) + (loops(m) ? 20 : 0) + (m.turn === 'uturn' ? 15 : 0);
}

export class Tree {
  private g: LaneGraph;
  readonly roots: Root[];
  private cost: Float64Array;
  private prev: Int32Array;
  private from: Int16Array;
  private heap = new Heap();
  private avoid?: Map<Edge, number>;

  constructor(g: LaneGraph, roots: Root[], avoid?: Map<Edge, number>) {
    this.g = g; this.roots = roots; this.avoid = avoid;
    const n = g.edges.length;
    this.cost = new Float64Array(n).fill(Infinity);
    this.prev = new Int32Array(n).fill(-1);
    this.from = new Int16Array(n);
    roots.forEach((r, i) => {
      const c = r.cost + (lenOf(r.e) - r.s) * rate(r.e);
      if (c < this.cost[r.e.id]) { this.cost[r.e.id] = c; this.from[r.e.id] = i; this.heap.push(c, r.e.id); }
    });
  }

  private grow(upto: number) {
    const E = this.g.edges, H = this.heap;
    while (H.top() < upto) {
      const c = H.top(), id = H.pop();
      if (c > this.cost[id]) continue;
      const e = E[id];
      for (const m of e.moves) {
        const f = m.to;
        if (!drivable(f)) continue;
        const n = c + step(e, m) + full(f) * rate(f) + (this.avoid?.get(f) ?? 0);
        if (n < this.cost[f.id]) { this.cost[f.id] = n; this.prev[f.id] = id; this.from[f.id] = this.from[id]; H.push(n, f.id); }
      }
    }
  }

  best<G extends Goal>(goals: readonly G[], least = 0, limit = 1500): Found<G> | null {
    const E = this.g.edges;
    let best = Infinity, pick: G | null = null, via = -1, root = -1;
    for (const q of goals) for (let i = 0; i < this.roots.length; i++) {
      const r = this.roots[i];
      if (r.e !== q.e || q.s < r.s + least) continue;
      const c = r.cost + q.cost + Math.max(0, q.s - r.s) * rate(q.e);
      if (c < best) { best = c; pick = q; root = i; }
    }
    let reach = 40;
    for (;;) {
      this.grow(Math.min(reach, best));
      if (reach >= best || !this.heap.size || reach > limit) break;
      let any = false;
      for (const q of goals) for (const u of q.e.revMoves) if (this.cost[u.id] < reach) { any = true; break; }
      if (any) {
        let low = Infinity;
        for (const q of goals) for (const u of q.e.revMoves) {
          if (this.cost[u.id] === Infinity) continue;
          const m = moveTo(u, q.e);
          if (m) low = Math.min(low, this.cost[u.id] + step(u, m) + q.s * rate(q.e) + q.cost + (this.avoid?.get(q.e) ?? 0));
        }
        if (low <= reach) break;
      }
      reach *= 1.6;
    }
    for (const q of goals) for (const u of q.e.revMoves) {
      if (!(this.cost[u.id] < best)) continue;
      const m = moveTo(u, q.e);
      if (!m) continue;
      const c = this.cost[u.id] + step(u, m) + q.s * rate(q.e) + q.cost + (this.avoid?.get(q.e) ?? 0);
      if (c < best) { best = c; pick = q; via = u.id; root = this.from[u.id]; }
    }
    if (!pick) return null;
    const edges = [pick.e];
    for (let id = via; id >= 0; id = this.prev[id]) edges.push(E[id]);
    return { root, goal: pick, edges: edges.reverse(), cost: best };
  }
}

export function upstream(goals: readonly Goal[], most: number, each: (e: Edge, metres: number, secs: number, goal: number) => void) {
  const seen = new Map<Edge, number>(), heap = new Heap(), list: { e: Edge; m: number; t: number; g: number }[] = [];
  const back = (e: Edge, metres: number, secs: number, g: number) => {
    for (const u of e.revMoves) {
      if (!drivable(u)) continue;
      const mv = moveTo(u, e);
      if (!mv || mv.turn === 'uturn' || loops(mv)) continue;
      const t = secs + delay(u, mv);
      if ((seen.get(u) ?? Infinity) <= t) continue;
      seen.set(u, t);
      heap.push(t, list.push({ e: u, m: metres, t, g }) - 1);
    }
  };
  goals.forEach((q, i) => back(q.e, q.s, span(q.e, q.s) + q.cost, i));
  while (heap.size) {
    const q = list[heap.pop()];
    if (seen.get(q.e)! < q.t) continue;
    each(q.e, q.m, q.t, q.g);
    const len = full(q.e);
    if (q.m + len < most) back(q.e, q.m + len, q.t + span(q.e, len) * (q.e.rank < 2 ? 3 : 1), q.g);
  }
}
