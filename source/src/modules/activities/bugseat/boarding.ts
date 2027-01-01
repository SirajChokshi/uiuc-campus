import type { Vehicle } from '../../vehicles/api.ts';
import type { Person } from '../packs/roadtrips/trip.ts';

export function usher(f: Person, car: Vehicle, gas: boolean, began: () => void) {
  if (f.boarding < 0 && !f.seated) { f.board(car, true); began(); }
  return f.boarding > (f.a.vehicle === car ? 4.5 : 2.6) || (f.boarding > 0.8 && gas);
}
