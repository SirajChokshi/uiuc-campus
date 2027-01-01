
import type { Building } from '../../../core/data.ts';
import type { PRoom, Plan } from '../plan.ts';

const DECK = /parking|garage|car ?park/i;
export const HALL = '-garage-lobby';

export function enclosedGarage(plan: Plan, r: PRoom, b: Building) {
  if (plan.floor.level !== 0) return false;
  if (r.kind === 'lobby') return String(r.src.id).endsWith(HALL) && b.facade?.ground?.windowStyle === 'none';
  if (r.kind !== 'garage' || r.src.tenant) return false;
  if (DECK.test(`${b.kind ?? ''} ${plan.host}`) || DECK.test(b.name ?? '')) return false;
  return b.facade?.windowStyle !== 'ribbon' || plan.rooms.some((q) => q.kind !== 'garage' && q.kind !== 'stairs' && q.kind !== 'elevator');
}
