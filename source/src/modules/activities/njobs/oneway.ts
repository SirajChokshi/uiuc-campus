import type { XZ } from '../../../core/data.ts';
import { dist, type RoadGraph } from '../graph.ts';
import { OneWays, type Spot } from '../pursuit-drive/oneway.ts';

const indexes = new WeakMap<RoadGraph, OneWays>();
const ON = 9;

function spot(g: RoadGraph, p: XZ): Spot | null {
  let ix = indexes.get(g);
  if (!ix) indexes.set(g, (ix = new OneWays(g, ON)));
  return ix.spot(p, ON);
}

export function driveFrom(g: RoadGraph, a: XZ, limit: number): (b: XZ) => number {
  if (g.empty) return () => 0;
  const s = spot(g, a), lead = s ? s.len - s.along : 0;
  const { len } = g.tree(s ? s.to : g.nearest(a), limit);
  return (b) => {
    const e = spot(g, b);
    if (!e) { const n = g.nearest(b); return lead + (len.get(n) ?? Infinity) + dist(b, g.nodes[n].at); }
    if (s && s.seg === e.seg && e.along >= s.along) return e.along - s.along + e.off;
    return lead + (len.get(e.from) ?? Infinity) + e.along + e.off;
  };
}

export function driveLength(g: RoadGraph, a: XZ, b: XZ) {
  if (g.empty) return 0;
  if (!spot(g, a) && !spot(g, b)) return g.route(a, b)?.length ?? 0;
  const d = driveFrom(g, a, dist(a, b) * 3 + 400)(b);
  return Number.isFinite(d) ? d : g.route(a, b)?.length ?? 0;
}
