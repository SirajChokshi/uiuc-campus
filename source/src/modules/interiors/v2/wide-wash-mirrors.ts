import type { Plan, PRoom } from '../plan.ts';
import type { Walls } from './tpl-home-mirror.ts';

const seen = new WeakMap<Plan, Map<number, Walls>>();

export function reflect(plan: Plan, r: PRoom, walls: Walls) {
  let m = seen.get(plan);
  if (!m) seen.set(plan, (m = new Map()));
  m.set(r.i, walls);
}
export const reflected = (plan: Plan, i: number): Walls | undefined => seen.get(plan)?.get(i);
