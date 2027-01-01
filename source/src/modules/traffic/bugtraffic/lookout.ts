import type { Group, Lane } from '../graph.ts';
import type { Agent } from '../sim.ts';

export function inTurn(a: Lane, b: Lane) {
  if (!a.src || !b.src || !a.dst || !b.dst) return false;
  const root = (l: Lane) => l.shared ?? l;
  const first = root(a.dst) === root(b.src) ? a : root(b.dst) === root(a.src) ? b : null;
  if (!first) return false;
  const then = first === a ? b : a;
  return root(first.src!) !== root(then.dst!) && first.move!.turn !== 'uturn' && then.move!.turn !== 'uturn';
}

export function comer(il: Lane | null | undefined, g: Group, links: Lane[], crosses: (o: Agent, links: Lane[], k: number) => boolean): Agent | undefined {
  if (!il || il.shared) return undefined;
  const q = il.agents;
  for (let i = 0; i < q.length && i < 4; i++) {
    const o = q[i];
    if (o.parked) return undefined;
    if (o.held.length) continue;
    if (i + 1 < q.length && o.plan[0]?.group === g && !crosses(o, links, 0)) continue;
    return o;
  }
  return undefined;
}

export function upstream(o: Agent, g: Group) {
  if (o.held.length && o.held[0].group === g) return false;
  return !!o.lane.src || o.lane.edge.to.group !== g;
}
