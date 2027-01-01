import type { Car } from '../vehicle.ts';
import { emptyDriven } from '../peaceful-borrow-keep/keep.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

const ROLLING = 2;

interface Walker { readonly car: Car | null; board(v: Car): boolean }

export function catchesEarly(v: Car) {
  if (!coverMayWalk(v)) return false;
  if (v.driver !== 'ai' || emptyDriven(v)) return true;
  return v.owner === 'traffic' && !v.unoccupied && v.kind !== 'police' && v.kind !== 'bus' && v.spec.l < 7 && Math.abs(v.speed) <= ROLLING;
}

export function takeEarly(v: Car, walk: Walker, board: (v: Car) => void) {
  if (!coverMayWalk(v)) return;
  if (v.driver !== 'ai' || emptyDriven(v)) board(v);
  else if (!walk.car) walk.board(v);
}
