import type { Agent } from '../sim.ts';

export function ringed(a: Agent) {
  let o = a.leader;
  if (!o || (o.lane === a.lane && a.seen !== o && o.s > a.s)) return false;
  for (let i = 0; o && i < 12; i++, o = o.leader) {
    if (o === a) return true;
    if (o.wait !== 'queue' || !o.atLight) return false;
  }
  return false;
}
