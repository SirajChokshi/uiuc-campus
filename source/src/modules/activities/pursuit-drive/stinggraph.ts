import { Topology, type RoadGraph } from '../graph.ts';
import { done, search, type Flat } from '../play-firesweep/flat.ts';

export interface Search {
  cost(n: number): number | undefined;
  len(n: number): number | undefined;
  pathTo(n: number): number[];
  each(f: (n: number, len: number) => void): void;
}

class Packed implements Search {
  private ids: Int32Array; private order: Int32Array;
  private c: Float64Array; private l: Float64Array; private prev: Int32Array;

  constructor(f: Flat, start: number, limit: number, seen?: Set<number>) {
    const P = new Int32Array(f.n).fill(-1), m = search(f, start, limit, P, seen), { C, L, order } = f.scratch;
    this.order = order.slice(0, m);
    const ids = (this.ids = this.order.slice().sort());
    this.c = new Float64Array(m); this.l = new Float64Array(m); this.prev = new Int32Array(m);
    for (let k = 0; k < m; k++) { const n = ids[k]; this.c[k] = C[n]; this.l[k] = L[n]; this.prev[k] = P[n]; }
    done(f, m);
  }
  private slot(n: number) {
    const ids = this.ids;
    let lo = 0, hi = ids.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1, v = ids[m]; if (v === n) return m; if (v < n) lo = m + 1; else hi = m - 1; }
    return -1;
  }
  cost(n: number) { const k = this.slot(n); return k < 0 ? undefined : this.c[k]; }
  len(n: number) { const k = this.slot(n); return k < 0 ? undefined : this.l[k]; }
  pathTo(n: number) {
    let k = this.slot(n);
    if (k < 0) return [];
    const out = [n];
    while (this.prev[k] >= 0) { out.push(this.prev[k]); k = this.slot(this.prev[k]); }
    return out.reverse();
  }
  each(f: (n: number, len: number) => void) { for (const n of this.order) f(n, this.l[this.slot(n)]); }
}

function addWrongWays(f: Flat) {
  const N = f.n, { first, to } = f, more: number[] = [], added = new Set<number>(), count = new Int32Array(N + 1);
  const has = (a: number, b: number) => { for (let e = first[a]; e < first[a + 1]; e++) if (to[e] === b) return true; return false; };
  for (let i = 0; i < N; i++) {
    count[i + 1] += first[i + 1] - first[i];
    for (let e = first[i]; e < first[i + 1]; e++) {
      const j = to[e], k = j * N + i;
      if (has(j, i) || added.has(k)) continue;
      added.add(k); more.push(j, i, e); count[j + 1]++;
    }
  }
  if (!more.length) return;
  for (let i = 0; i < N; i++) count[i + 1] += count[i];
  const E = count[N], fill = count.slice(0, N), dest = new Int32Array(E), lens = new Float64Array(E), link = new Int32Array(E), costs = new Float64Array(E);
  const add = (i: number, j: number, len: number, cost: number) => { const e = fill[i]++; dest[e] = j; lens[e] = len; link[e] = e; costs[e] = cost; };
  for (let i = 0; i < N; i++) for (let e = first[i]; e < first[i + 1]; e++) add(i, to[e], f.len(e), f.cost(e));
  for (let k = 0; k < more.length; k += 3) { const len = f.len(more[k + 2]); add(more[k], more[k + 1], len, len * 12 + 150); }
  f.first = count; f.to = dest; f.lens = lens; f.link = link; f.costs = costs;
}

export class StingStore extends Topology {
  f: Flat | null = null;
  override adopt(f: Flat) { addWrongWays(f); super.adopt(f); this.f = f; }
}

export function searchFrom(g: RoadGraph, store: StingStore | null, start: number, limit: number, seen?: Set<number>): Search {
  if (store?.f) return new Packed(store.f, start, limit, seen);
  const t = g.tree(start, limit, seen);
  return { cost: (n) => t.cost.get(n), len: (n) => t.len.get(n), pathTo: t.pathTo, each: (fn) => { for (const [n, l] of t.len) fn(n, l); } };
}
