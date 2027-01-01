import type { LiveBus } from '../fleet.ts';

export const canMake = (b: LiveBus, i: number) => i !== b.trip.i || b.serve || b.toCall(i) > (b.v * b.v) / 7 + 0.5;

export function stopToMake(b: LiveBus, i: number) {
  const ahead = b.ahead();
  if (ahead.includes(i) && canMake(b, i)) return i;
  return ahead.find((k) => canMake(b, k)) ?? -1;
}
