import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Activity, Plan } from '../plan.ts';

const at = (v: Vehicle): XZ => [v.position.x, v.position.z];
const old = new WeakSet<Vehicle>();
export const leftOver = (v: Vehicle) => old.has(v);

function inTheWay(a: Activity, plan: Plan, p: XZ) {
  if (a.id.startsWith('encounters-')) return false;
  if (plan.course || plan.script?.meet || a.kind === 'intro' || a.id === 'jobs-pursuit') return true;
  if (plan.script && !a.dynamic) return true;
  if (plan.vehicle && ['bus', 'truck', 'firetruck'].includes(plan.vehicle.kind) && dist(plan.vehicle.at, p) < 20) return true;
  return plan.steps.some((s) => !s.script?.hide?.() && (dist(s.at, p) < 10 || (!!s.npc && dist(s.npc.at, p) < 6)));
}

export function spare(loaners: Vehicle[], ctx: Ctx, a: Activity, plan: Plan, here: XZ, away: boolean, drop: () => Vehicle[]): Vehicle[] {
  const { player, vehicles } = ctx.services;
  const v = away || plan.from ? undefined : loaners.filter((q) => q !== player.vehicle && vehicles?.all.includes(q) && dist(at(q), here) < 120).pop();
  if (!v || inTheWay(a, plan, at(v))) return drop();
  loaners.splice(loaners.indexOf(v), 1);
  old.add(v);
  return [v, ...drop()];
}

export function sweep(loaners: Vehicle[], ctx: Ctx, here: XZ): Vehicle[] {
  if (!loaners.length) return loaners;
  const { player, vehicles } = ctx.services;
  return loaners.filter((v) => {
    if (!old.has(v)) return true;
    if (v === player.vehicle) { old.delete(v); return true; }
    if (!vehicles.all.includes(v)) return false;
    if (dist(at(v), here) < 250) return true;
    vehicles.remove(v);
    return false;
  });
}
