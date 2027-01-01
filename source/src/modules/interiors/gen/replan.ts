import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { restroomWays } from '../fix/partywalls-restroom.ts';

export function replan(L: InteriorLayout, b: Building, entrances: Entrance[]): InteriorLayout {
  return restroomWays(L, b, entrances);
}
