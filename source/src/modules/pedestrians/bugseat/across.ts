import type { CabinSeat, Vehicle } from '../../vehicles/api.ts';

export const SLIDE = 0.45;

const ownDoor = (s: CabinSeat) => !s.yaw && (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) <= 0.5 : s.door.own && s.door.x * s.at.x > 0);

export function slideAcross(v: Vehicle, who: object, index: number, toward: { x: number; z: number }, open: (index: number) => boolean): CabinSeat | null {
  const cabin = v.cabin, from = cabin?.seats[index];
  if (!cabin?.shift || !from?.rear || !ownDoor(from)) return null;
  const to = cabin.seats.find((s) => s.rear && s.side !== from.side && Math.abs(s.at.z - from.at.z) < 0.4 && ownDoor(s));
  if (!to) return null;
  const right = (toward.x - v.position.x) * Math.cos(v.yaw) - (toward.z - v.position.z) * Math.sin(v.yaw);
  const nearer = (to.side === 'right' ? right : -right) > 1.5;
  if ((!nearer && open(index)) || !open(to.index)) return null;
  return cabin.shift(who, to) ? to : null;
}
