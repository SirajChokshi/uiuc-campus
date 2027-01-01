import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import type { BuildingLooks } from './spec.ts';

export function shape(L: InteriorLayout, _b: Building, _ents: Entrance[], _looks: BuildingLooks): InteriorLayout {
  return L;
}
