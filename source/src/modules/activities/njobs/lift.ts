import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import { kit, type Activity } from '../plan.ts';
import type { Sites } from '../sites.ts';

export const TREK = 400;

export function approach(sites: Sites, from: XZ, to: XZ): XZ {
  const way = sites.graph('walk').route(to, from);
  if (way && way.length > 40) {
    const q = way.sample(30).at;
    if (dist(q, to) > 12 && dist(q, to) < 50 && !sites.blocked(q, 0.8)) return [q[0], q[1]];
  }
  return sites.nearby(to, 18, 35, kit.yawTo(to, from));
}

export function liftFarStarts(list: readonly Activity[], sites: Sites, riding: () => boolean) {
  for (const a of list) {
    if (a.pack || !a.dynamic || (a.kind !== 'delivery' && a.kind !== 'tour')) continue;
    const plain = a.plan;
    a.plan = (from, n, rng) => {
      const p = plain.call(a, from, n, rng), s = p?.steps[0];
      if (!p || n < 0 || !s || p.from || p.vehicle || p.script || dist(from, s.at) <= TREK || riding()) return p;
      p.from = approach(sites, from, s.at);
      return p;
    };
  }
}
