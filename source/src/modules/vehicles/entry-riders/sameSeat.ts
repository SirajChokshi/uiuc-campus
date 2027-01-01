import type { Cabin, CabinSeat } from '../cabinfit/api.ts';

export const hasOwnDoor = (s: CabinSeat) => s.door.own !== false;

let kept: { cabin: Cabin; seat: CabinSeat } | null = null;

export function inSeat(cabin: Cabin | undefined, seat: CabinSeat | undefined, sit: () => unknown) {
  kept = cabin && seat?.index ? { cabin, seat } : null;
  try { sit(); } finally { kept = null; }
}

export function keptSeat(cabin: Cabin, who: object, got: CabinSeat): CabinSeat {
  const s = kept?.cabin === cabin ? cabin.seats[kept.seat.index] : undefined;
  return s && s.index !== got.index && cabin.shift?.(who, s) ? s : got;
}
