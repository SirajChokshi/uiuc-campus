import type { Vehicle } from '../../vehicles/api.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';

const rushing = new WeakMap<Agent, { until: number; pace: number }>();

export function hornRush(sim: Sim, a: Agent) {
  const lead = a.group?.leader ?? a;
  if (lead.state !== 'cross') return 0;
  const r = rushing.get(lead);
  if (!r) return 0;
  if (sim.time < r.until) return r.pace;
  rushing.delete(lead);
  return 0;
}

export function hornAnswer(sim: Sim, a: Agent, v: Vehicle, ahead: number) {
  const gap = ahead - (v.size?.z || 4.5) / 2, sp = v.speed || 0, mine = v.driver === 'player';
  if (Math.abs(a.position.y - v.position.y) > 3) return true;
  if (mine && sp > 5 && gap < 6 + sp && !calmly()) return false;
  const lead = a.group?.leader ?? a;
  if (a.state === 'cross' && lead.state === 'cross') {
    if (gap > (mine ? 22 : 12)) return true;
    rushing.set(lead, { until: sim.time + 3 + (lead.id % 4) * 0.5, pace: (mine ? 2.2 : 1.75) + (lead.id % 5) * 0.07 });
    return true;
  }
  return !mine || gap > 15;
}
