import type { Agent } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';

const ends = new WeakMap<WEdge, [WNode | null, WNode | null]>();
const endOf = (e: WEdge, dir: number) => (dir > 0 ? e.b : e.a);

function farCurb(e: WEdge, dir: number) {
  let pair = ends.get(e);
  if (!pair) ends.set(e, (pair = [null, null]));
  const i = dir > 0 ? 0 : 1;
  if (pair[i]) return pair[i]!;
  let c = e, n = endOf(e, dir), from = endOf(e, -dir);
  for (let k = 0; k < 8 && !n.edges.some((o) => o.kind !== 'crossing'); k++) {
    const l = Math.hypot(n.x - from.x, n.z - from.z) || 1, ux = (n.x - from.x) / l, uz = (n.z - from.z) / l;
    let next: WEdge | null = null, best = 0.5;
    for (const o of n.edges) {
      if (o === c || o.kind !== 'crossing') continue;
      const m = o.a === n ? o.b : o.a, s = ((m.x - n.x) * ux + (m.z - n.z) * uz) / (Math.hypot(m.x - n.x, m.z - n.z) || 1);
      if (s > best) { best = s; next = o; }
    }
    if (!next) break;
    from = n; c = next; n = c.a === n ? c.b : c.a;
  }
  return (pair[i] = n);
}

export function farSide(a: Agent): { readonly x: number; readonly z: number } | null {
  if (a.state !== 'cross') return null;
  const l = a.group?.leader ?? a;
  return !l.goal && l.edge?.kind === 'crossing' ? farCurb(l.edge, l.dir) : null;
}
