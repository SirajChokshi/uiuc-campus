import type { Plan } from '../plan.ts';
import { Shell, flushExits } from './clear-b-body.ts';
import { mendDoors } from './clear-b-doors.ts';

const mine = (p: Plan) => p.root >= 0 && !(p.floor as { curated?: unknown }).curated && !p.rooms.some((r) => r.kind === 'reserved' || r.src.home);

export function clearPlan(p: Plan, id: string) {
  try {
    if (!mine(p)) return;
    flushExits(p);
    mendDoors(new Shell(p));
  } catch (err) { console.warn(`[interiors] could not mend doorways in ${id}`, err); }
}
