import { walkEdge, type WEdge, type WalkNet, type WNode } from '../network.ts';
import type { Door } from '../spots.ts';

export interface Field { edge: WEdge; s: number; cost: Map<WNode, number> }

const REACH = 220;
const cache = new WeakMap<Door, Field | null>();

export function fieldTo(net: WalkNet, d: Door): Field | null {
  const had = cache.get(d);
  if (had !== undefined) return had;
  const h = net.nearest(d.ax, d.az, 8, walkEdge);
  if (!h) { cache.set(d, null); return null; }
  const f: Field = { edge: h.edge, s: h.s, cost: new Map() };
  cache.set(d, f);
  const open: WNode[][] = [], cost = f.cost;
  const put = (n: WNode, c: number) => { if (c > REACH || c >= (cost.get(n) ?? Infinity)) return; cost.set(n, c); (open[c | 0] ??= []).push(n); };
  put(h.edge.a, h.s); put(h.edge.b, h.edge.len - h.s);
  const done = new Set<WNode>();
  for (let i = 0; i < open.length; i++) for (const n of open[i] ?? []) {
    if (done.has(n)) continue;
    done.add(n);
    const c = cost.get(n)!;
    for (const e of n.edges) put(e.a === n ? e.b : e.a, c + e.len * (e.kind === 'cycle' ? 1.6 : e.kind === 'crossing' ? 1.3 : 1));
  }
  return f;
}

export function onward(f: Field, n: WNode, e: WEdge) {
  if (e === f.edge) return 0;
  const o = e.a === n ? e.b : e.a;
  return e.len + (f.cost.get(o) ?? Infinity);
}
