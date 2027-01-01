import type { CabinSeat } from '../cabinfit/api.ts';

const ownDoor = (s: CabinSeat) => !s.yaw && (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) <= 0.5 : s.door.own && s.door.x * s.at.x > 0);

export function frontOfCoupe(seats: readonly CabinSeat[], free: readonly CabinSeat[]): CabinSeat | null {
  const back = seats.filter((s) => s.rear);
  if (!back.length || back.some(ownDoor)) return null;
  return free.find((s) => !s.rear && ownDoor(s)) ?? null;
}
