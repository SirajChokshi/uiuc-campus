import type { RoadGraph } from '../../../graph.ts';

type Tree = ReturnType<RoadGraph['tree']>;

class Search {
  private g: RoadGraph; private limit: number; private seen?: Set<number>;
  private C: Float64Array; private L: Float64Array; private P: Int32Array;
  private hc = new Float64Array(256); private hn = new Int32Array(256); private size = 0;
  private order: number[];
  private done: Uint8Array;

  constructor(g: RoadGraph, start: number, limit: number, seen?: Set<number>) {
    const N = g.nodes.length;
    this.g = g; this.limit = limit; this.seen = seen;
    this.C = new Float64Array(N).fill(Infinity); this.L = new Float64Array(N); this.P = new Int32Array(N).fill(-1); this.done = new Uint8Array(N);
    this.C[start] = 0; this.order = [start];
    this.push(0, start);
  }
  private push(c: number, n: number) {
    if (this.size === this.hc.length) {
      const a = new Float64Array(this.size * 2), b = new Int32Array(this.size * 2);
      a.set(this.hc); b.set(this.hn); this.hc = a; this.hn = b;
    }
    const H = this.hc, I = this.hn;
    let i = this.size++;
    while (i > 0) { const p = (i - 1) >> 1; if (H[p] <= c) break; H[i] = H[p]; I[i] = I[p]; i = p; }
    H[i] = c; I[i] = n;
  }
  grow(want: number) {
    const { C, L, P, done, g, limit, seen } = this, nodes = g.nodes;
    while (this.size && (want < 0 || !done[want])) {
      const H = this.hc, I = this.hn, c = H[0], i = I[0], last = --this.size, ec = H[last], en = I[last];
      if (last) {
        let k = 0;
        for (;;) {
          let q = k * 2 + 1;
          if (q >= last) break;
          if (q + 1 < last && H[q + 1] < H[q]) q++;
          if (H[q] >= ec) break;
          H[k] = H[q]; I[k] = I[q]; k = q;
        }
        H[k] = ec; I[k] = en;
      }
      if (c > C[i]) continue;
      done[i] = 1;
      const edges = nodes[i].edges, l = L[i];
      for (let e = 0; e < edges.length; e++) {
        const E = edges[e], to = E.to, nc = c + E.cost * (seen?.has(to) ? 8 : 1), nl = l + E.len;
        if (nl > limit || nc >= C[to]) continue;
        if (C[to] === Infinity) this.order.push(to);
        C[to] = nc; L[to] = nl; P[to] = i; this.push(nc, to);
      }
    }
  }
  cost(n: number) { if (!(n >= 0 && n < this.C.length)) return undefined; this.grow(n); return this.C[n] === Infinity ? undefined : this.C[n]; }
  len(n: number) { return this.C[n] === Infinity || !(n >= 0) ? Infinity : this.L[n]; }
  pathTo(n: number) {
    if (this.cost(n) === undefined) return [];
    const out = [n];
    while (this.P[out[out.length - 1]] >= 0) out.push(this.P[out[out.length - 1]]);
    return out.reverse();
  }
  map(of: 'cost' | 'len') {
    this.grow(-1);
    const a = of === 'cost' ? this.C : this.L, m = new Map<number, number>();
    for (const n of this.order) m.set(n, a[n]);
    return m;
  }
}

export function lazyTree(g: RoadGraph, start: number, limit: number, seen?: Set<number>): Tree {
  const s = new Search(g, start, limit, seen && new Set(seen));
  const view = (of: 'cost' | 'len') => {
    let full: Map<number, number> | undefined;
    const all = () => (full ??= s.map(of));
    const get = of === 'cost' ? (n: number) => s.cost(n) : (n: number) => (s.cost(n) === undefined ? undefined : s.len(n));
    const has = (n: number) => s.cost(n) !== undefined;
    return new Proxy(new Map<number, number>(), {
      get(_t, k) {
        if (k === 'get') return get;
        if (k === 'has') return has;
        const m = all(), v = Reflect.get(m, k, m);
        return typeof v === 'function' ? v.bind(m) : v;
      },
    });
  };
  return { cost: view('cost'), len: view('len'), pathTo: (n) => s.pathTo(n) };
}
