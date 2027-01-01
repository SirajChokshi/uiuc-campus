import type { Store } from '../cabby-core/parts.ts';
import { count } from './clean.ts';

const PER_SHIFT = 3, MOST_SHIFTS = 10000;
const STANDS = ['taxi-0', 'taxi-1'];
const START = [4.8, 4.5, 4.7, 4.9];

const shifts = (store: Store, k: string) => Math.min(MOST_SHIFTS, Math.floor(count(store, k)));

export function legacyOf(store: Store): { rides: number; rating: number } {
  const m = count(store, 'medal.taxi'), medal = m >= 1 && m <= 3 ? Math.floor(m) : 0;
  let n = Math.max(shifts(store, 'done.taxi'), shifts(store, 'tried.taxi'), shifts(store, 'roll.taxi'));
  if (!n && (medal || count(store, 'best.taxi'))) n = 1;
  for (const s of STANDS) n += shifts(store, `done.${s}`) || (count(store, `best.${s}`) ? 1 : 0);
  return { rides: Math.min(MOST_SHIFTS, n) * PER_SHIFT, rating: START[medal] };
}
