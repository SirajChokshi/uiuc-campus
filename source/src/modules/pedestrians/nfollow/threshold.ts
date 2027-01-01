import type { Leg, Route } from '../actors/router.ts';
import type { WEdge, WalkNet } from '../network.ts';
import type { Obstacles } from '../obstacles.ts';

const spans = (e: WEdge | null | undefined): e is WEdge => !!e && (e.through || !!e.deck);

export function ontoSpan(r: Route, leg: Leg, s: number, p: { x: number; z: number }, net: WalkNet, obs: Obstacles): Leg {
  if (leg.edge) return leg;
  const i = r.legs.indexOf(leg), next = r.legs[i + 1], prev = r.legs[i - 1];
  let e: WEdge | null = null;
  if (next && spans(next.edge) && next.from - s < 2.5) e = next.edge;
  else if (prev && spans(prev.edge) && s - leg.from < 2.5) e = prev.edge;
  else if (r.legs.length === 1 && r.line.len < 4.5 && (obs.inWater(r.x, r.z) || obs.buildingAt(r.x, r.z) || obs.inWater(p.x, p.z) || obs.buildingAt(p.x, p.z))) {
    e = net.nearest(r.x, r.z, 2.5, spans)?.edge ?? net.nearest(p.x, p.z, 2.5, spans)?.edge ?? null;
  }
  return e && net.nearest(p.x, p.z, 3, (q) => q === e) ? { from: leg.from, to: leg.to, edge: e, s0: 0, dir: 1 } : leg;
}
