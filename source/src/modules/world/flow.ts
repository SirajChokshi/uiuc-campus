import type { XZ } from '../../core/data.ts';
import { other, type Graph, type GNode } from './graph.ts';
import { Heap } from './route.ts';

export function footFlow(g: Graph, dests: XZ[], range = 600, spread = 70): Float32Array {
  const flow = new Float32Array(g.edges.length), seeds: GNode[] = [];
  for (const [x, z] of dests) {
    const h = g.near(x, z, 30, (e) => e.cls === 'walk')[0];
    if (!h) continue;
    const n = Math.hypot(h.e.a.x - x, h.e.a.z - z) < Math.hypot(h.e.b.x - x, h.e.b.z - z) ? h.e.a : h.e.b;
    if (!seeds.some((s) => Math.hypot(s.x - x, s.z - z) < spread)) seeds.push(n);
  }
  const isSeed = new Set(seeds);
  const N = g.nodes.length, D = new Float64Array(N).fill(Infinity), W = new Float64Array(N), P = new Int32Array(N);
  for (const src of seeds) {
    const heap = new Heap(), order: GNode[] = [];
    D[src.i] = 0; W[src.i] = 0; P[src.i] = -1; heap.push(0, src.i);
    while (heap.size) {
      const key = heap.k[0], u = g.nodes[heap.pop()];
      if (key > D[u.i]) continue;
      order.push(u);
      for (const e of u.edges) {
        const v = other(e, u), d = key + e.line.len * (e.kind === 'steps' ? 1.3 : e.tags.access === 'no' || e.tags.access === 'private' ? 3 : 1);
        if (d < D[v.i] && d <= range) { if (D[v.i] === Infinity) W[v.i] = isSeed.has(v) ? 1 : 0; D[v.i] = d; P[v.i] = e.i; heap.push(d, v.i); }
      }
    }
    for (let i = order.length - 1; i > 0; i--) {
      const u = order[i], w = W[u.i];
      if (w) { const e = g.edges[P[u.i]]; flow[e.i] += w * 0.5; W[other(e, u).i] += w; }
      D[u.i] = Infinity;
    }
    D[src.i] = Infinity;
  }
  return flow;
}
