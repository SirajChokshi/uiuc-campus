import type { RoadGraph } from '../../../graph.ts';
import type { Roads } from '../../../packs/jobs/roads.ts';
import { lazyTree } from '../chain/search.ts';
import { Streets } from './streets.ts';

export function quick(net: Streets, roads: Roads): Streets {
  const g = net.g;
  if (!g?.nodes || typeof g.tree !== 'function') return net;
  const kept = new Map<string, ReturnType<RoadGraph['tree']>>();
  const view = Object.create(g) as RoadGraph;
  view.tree = (start, limit, seen, turnCost = 0) => {
    if (turnCost) return g.tree(start, limit, seen, turnCost);
    if (seen && seen.size > 1) return lazyTree(g, start, limit, seen);
    const key = `${start}:${limit}:${seen ? [...seen][0] : ''}`;
    let t = kept.get(key);
    if (!t) kept.set(key, (t = lazyTree(g, start, limit, seen)));
    return t;
  };
  const out = new Streets(roads, view);
  return out.g === view ? out : net;
}
