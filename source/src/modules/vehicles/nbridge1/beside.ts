import type { Car } from '../vehicle.ts';

export function openSide(v: Car, side: number) {
  const cabin = v.cabin, own = cabin?.seats[0];
  if (!side || !cabin || !own || own.at.x * side > -0.2) return side;
  cabin.pick();
  for (const { seat } of cabin.claimed) if (seat && !seat.rear && seat.at.x * side > 0.2) return 0;
  return side;
}
