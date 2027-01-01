import type { Road, XZ } from '../../../core/data.ts';
import { Graph, type Edge, type GNode, type Hit } from '../graph.ts';
import { Router } from '../route.ts';
import { Line, cellKey } from '../util.ts';
import { CELL, CLS, type WalkNet } from './fzdrive-walk-pack.ts';

const KEEP = 4000;

interface LiteEdge { i: number; a: GNode; b: GNode; line: Line; made?: boolean }

export function walkRouter(w: WalkNet, roads: Road[]): Router {
  const N = w.first.length - 1, E = w.a.length;
  const cells = new Map<number, number>();
  for (let c = 0; c < w.cellI.length; c++) cells.set(cellKey(w.cellI[c], w.cellJ[c]), c);
  let nodes = new Map<number, GNode>(), edges = new Map<number, LiteEdge>();

  class Node {
    i: number; x: number; z: number; list?: Edge[];
    constructor(i: number) { this.i = i; this.x = w.at[i * 2]; this.z = w.at[i * 2 + 1]; }
    get edges() {
      if (!this.list) { const l: Edge[] = []; for (let k = w.first[this.i]; k < w.first[this.i + 1]; k++) l.push(edge(w.adj[k])); this.list = l; }
      return this.list;
    }
  }
  const node = (i: number) => { let n = nodes.get(i); if (!n) nodes.set(i, (n = new Node(i) as unknown as GNode)); return n; };
  const line = (i: number) => { const p: XZ[] = []; for (let k = w.from[i]; k < w.from[i + 1]; k++) p.push([w.pts[k * 2], w.pts[k * 2 + 1]]); return new Line(p); };
  const edge = (i: number) => {
    let e = edges.get(i);
    if (!e) edges.set(i, (e = { i, a: node(w.a[i]), b: node(w.b[i]), line: line(i) }));
    return e as unknown as Edge;
  };
  const full = (i: number) => {
    const e = edge(i) as unknown as LiteEdge & Edge;
    if (!e.made) { e.made = true; e.cls = CLS[w.cls[i]]; e.road = roads[w.road[i]]; e.hw = w.hw[i]; }
    return e as Edge;
  };

  const g = new Graph([], true);
  const list = <T>(n: number, get: (i: number) => T) => new Proxy([] as T[], { get: (_, k) => (k === 'length' ? n : get(+(k as string))) });
  g.nodes = list(N, node);
  g.edges = list(E, full);
  const seen = new Uint32Array(w.pts.length / 2); let gen = 0;
  g.near = (x, z, r, f) => {
    const best = new Map<Edge, Hit>(); gen++;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const c = cells.get(cellKey(i, j));
        if (c === undefined) continue;
        for (let s = w.cellAt[c]; s < w.cellAt[c + 1]; s++) {
          const ei = w.segE[s], k = w.segK[s], id = w.from[ei] + k;
          if (seen[id] === gen) continue;
          seen[id] = gen;
          const e = full(ei);
          if (f && !f(e)) continue;
          const h = g.hit({ e, k }, x, z);
          if (h.d <= r && h.d < (best.get(e)?.d ?? Infinity)) best.set(e, h);
        }
      }
    return [...best.values()].sort((p, q) => p.d - q.d);
  };

  const R = new Router(new Graph([], true), 'walk');
  Object.assign(R, { g, cost: w.cost, comp: w.comp, compSize: w.compSize, minCost: w.minCost, gs: new Float64Array(N), prev: new Int32Array(N), stamp: new Uint32Array(N) });
  const route = R.route.bind(R);
  R.route = (p, q) => {
    if (edges.size > KEEP) { nodes = new Map(); edges = new Map(); }
    return route(p, q);
  };
  return R;
}
