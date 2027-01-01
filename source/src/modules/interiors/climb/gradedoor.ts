import type { PortalDoor } from '../../../core/portals.ts';
import type { Exit, Plan } from '../plan.ts';
import { wellOf } from './sidegrade-well.ts';

export function gradeDoor(plan: Plan, e: Exit, door: PortalDoor): PortalDoor {
  const w = wellOf(plan, e);
  if (w) door.y -= w.drop;
  return door;
}
