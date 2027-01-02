import type { InteriorFloor } from '../api.ts';
import type { PLink, Plan } from '../plan.ts';

const leads = new WeakMap<Plan, Map<PLink, { up?: string; down?: string }>>();
const closed = new WeakMap<Plan, Set<number>>();

export function signLeads(P: Plan, to: Map<PLink, { up?: string; down?: string }>, shut: Set<number>) { leads.set(P, to); closed.set(P, shut); }
export const fillLeads = (P: Plan, l: PLink, dir: 'up' | 'down') => leads.get(P)?.get(l)?.[dir];
export const fillShuts = (P: Plan, f: InteriorFloor) => !!closed.get(P)?.has(f.level);
