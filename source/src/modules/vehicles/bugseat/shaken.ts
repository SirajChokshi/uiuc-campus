import type { Life } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

const shaken = new WeakMap<Car, Life>();

export function keepSeated(l: Life) { if (l.v.kind !== 'police') shaken.set(l.v, l); }

export function manned(v: Car) {
  if (v.driver !== 'none') return true;
  const l = shaken.get(v);
  if (!l) return false;
  if (l.struck || l.leaving) return true;
  shaken.delete(v);
  return false;
}
