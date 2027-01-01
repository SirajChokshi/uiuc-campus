
import { dissolveVehicle } from '../../vehicles/popin/spawns-arrive.ts';
import type { Stage } from '../packs/encounters/stage.ts';

export function dissolveRides(st: Pick<Stage, 'ctx' | 'cars'>) {
  for (const v of st.cars) dissolveVehicle(st.ctx, v);
}
