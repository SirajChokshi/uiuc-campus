import { letGo, reachFor } from '../../characters/climb/carin/handle.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { worksDoor } from '../../vehicles/entry-hands/mine.ts';
import { jacking } from '../../vehicles/carin/state.ts';

export function reachIn(v: Vehicle, s: Parameters<typeof reachFor>[1]) {
  const j = jacking();
  if (worksDoor(v) || (j?.v === v && j.plan.style !== 'scramble')) letGo();
  else reachFor(v, s);
}
