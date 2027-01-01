
export interface Way<E> { c: number; via: E | null; back: Way<E> | null }

export class Reach<E> {
  private G: Graph<E>;
  private ways = new Map<number, Way<E>>();
  private hc: number[] = [0];
  private hn: number[];
  private hw: Way<E>[];

  constructor(G: Graph<E>, start: number) {
    const w = { c: 0, via: null, back: null };
    this.G = G; this.hn = [start]; this.hw = [w]; this.ways.set(start, w);
  }

  to(node: number, most = Infinity): Way<E> | null {
    const hc = this.hc;
    let w = this.ways.get(node);
    while (hc.length > 0 && hc[0] <= most && !(w !== undefined && w.c <= hc[0])) {
      this.step();
      w = this.ways.get(node);
    }
    return w !== undefined && w.c <= most ? w : null;
  }

  private step() {
    const { hc, hn, hw, ways } = this, { first, dest, cost, edge, limit } = this.G;
    const c = hc[0], n = hn[0], w = hw[0];
    const lc = hc.pop()!, ln = hn.pop()!, lw = hw.pop()!, size = hc.length;
    if (size) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= size) break;
        if (k + 1 < size && hc[k + 1] < hc[k]) k++;
        if (hc[k] >= lc) break;
        hc[i] = hc[k]; hn[i] = hn[k]; hw[i] = hw[k]; i = k;
      }
      hc[i] = lc; hn[i] = ln; hw[i] = lw;
    }
    if (c > w.c) return;
    for (let k = first[n], e = first[n + 1]; k < e; k++) {
      const nc = c + cost[k];
      if (nc > limit) continue;
      const m = dest[k];
      let v = ways.get(m);
      if (v === undefined) ways.set(m, (v = { c: nc, via: edge[k], back: w }));
      else if (nc >= v.c) continue;
      else { v.c = nc; v.via = edge[k]; v.back = w; }
      let i = hc.length;
      hc.push(nc); hn.push(m); hw.push(v);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (hc[p] <= nc) break;
        hc[i] = hc[p]; hn[i] = hn[p]; hw[i] = hw[p]; i = p;
      }
      hc[i] = nc; hn[i] = m; hw[i] = v;
    }
  }
}

export class Graph<E> {
  private ids = new Map<string, number>();
  readonly first: Int32Array;
  readonly dest: Int32Array;
  readonly cost: Float64Array;
  readonly edge: E[];
  readonly limit: number;
  private searches: (Reach<E> | undefined)[] = [];

  constructor(edges: readonly E[], from: (e: E) => string, to: (e: E) => string, cost: (e: E) => number, limit: number) {
    this.limit = limit;
    const id = (s: string) => { let i = this.ids.get(s); if (i === undefined) this.ids.set(s, (i = this.ids.size)); return i; };
    const n = edges.length, a = new Int32Array(n), b = new Int32Array(n);
    for (let i = 0; i < n; i++) { a[i] = id(from(edges[i])); b[i] = id(to(edges[i])); }
    const first = (this.first = new Int32Array(this.ids.size + 1));
    for (let i = 0; i < n; i++) first[a[i] + 1]++;
    for (let i = 1; i < first.length; i++) first[i] += first[i - 1];
    const fill = first.slice();
    this.dest = new Int32Array(n); this.cost = new Float64Array(n); this.edge = new Array(n);
    for (let i = 0; i < n; i++) { const k = fill[a[i]]++; this.dest[k] = b[i]; this.cost[k] = cost(edges[i]); this.edge[k] = edges[i]; }
  }

  id(s: string) { return this.ids.get(s)!; }
  from(node: number) { return (this.searches[node] ??= new Reach(this, node)); }
}
