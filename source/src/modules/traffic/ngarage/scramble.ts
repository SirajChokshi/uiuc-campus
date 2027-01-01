import { BIKE, type Group } from '../graph.ts';
import type { Agent, Sim } from '../sim.ts';

const holds = new WeakMap<Group, number>();
let any = false;

export function keptOut(sim: Sim, a: Agent, g: Group, dist: number) {
  if (!any) return false;
  const until = holds.get(g);
  if (until === undefined || sim.time > until) return false;
  return a.v < 1 || dist > (a.v * a.v) / 12 - 1;
}

const groupsAt = new WeakMap<Sim, Map<number, Group[]>>();
function near(sim: Sim, x: number, z: number) {
  let m = groupsAt.get(sim);
  if (!m) groupsAt.set(sim, (m = new Map()));
  const key = Math.round(x) * 100000 + Math.round(z);
  let l = m.get(key);
  if (!l) m.set(key, (l = sim.g.groups.filter((g) => g.nodes.some((n) => !n.minor && Math.hypot(n.x - x, n.z - z) < 8))));
  return l;
}

export function shareMiddle(sim: Sim, x: number, z: number, hold: boolean) {
  let busy = false;
  for (const g of near(sim, x, z)) {
    if (hold) { holds.set(g, sim.time + 1); any = true; } else holds.delete(g);
    for (const o of g.active) {
      if (o.dead || (o.cls === BIKE && o.v < 1)) continue;
      if (o.still < 15) { busy = true; break; }
    }
  }
  return busy;
}
