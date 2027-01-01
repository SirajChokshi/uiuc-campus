import type { Vehicle } from '../../vehicles/api.ts';
import type { Person } from '../packs/roadtrips/trip.ts';
import { keepWalker } from '../play-uniforms/gender.ts';

export function usher(f: Person, car: Vehicle, gas: boolean, began: () => void) {
  if (f.boarding < 0 && !f.seated) { keepWalker(f.a, 'passenger'); f.board(car, true); began(); }
  return f.boarding > (f.a.vehicle === car ? 4.5 : 2.6) || (f.boarding > 0.8 && gas);
}
