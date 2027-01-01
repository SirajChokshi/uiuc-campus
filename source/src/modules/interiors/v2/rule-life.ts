
import type { Part } from '../../indoorlife/casting.ts';
import type { Hall, Place } from '../../indoorlife/rooms.ts';
import * as crowd from './rule-life-crowd.ts';
import * as solo from './rule-life-solo.ts';

export const withCrowds = (hall: Hall) => 'arrival' in hall;

export function keepLife(hall: Hall, uses: crowd.Uses) {
  if (withCrowds(hall)) crowd.keepLife(hall as Parameters<typeof crowd.keepLife>[0], uses); else solo.keepLife(hall, uses);
}

export function settleLife(hall: Hall, p: Place, cast: Part[], c: solo.Casting): Part[] {
  return withCrowds(hall) ? crowd.settleLife(hall as Parameters<typeof crowd.settleLife>[0], p, cast, c) : solo.settleLife(hall, p, cast, c);
}
