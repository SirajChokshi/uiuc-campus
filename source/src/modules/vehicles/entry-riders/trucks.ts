import { cabDoor, offCab } from '../../characters/animcarinb/cab.ts';
import type { Vehicle } from '../api.ts';

type P2 = { x: number; z: number };
const SILL = 0.62, DOWN = 0.12;

export const truckCab = (v: Vehicle) => v.kind !== 'bus' && (v.size?.z ?? 0) >= 7 && cabDoor(v);

export const offTruck = (v: Vehicle, seat: P2, dx: number, room: Readonly<P2>) => (truckCab(v) ? offCab(v, seat, { x: dx, z: 0 }, room) : room);

export function standOffTruck(v: Vehicle, o: readonly number[], e: [number, number], dx: number) {
  if (!truckCab(v)) return;
  const room = offCab(v, { x: o[0], z: o[2] }, { x: dx, z: e[1] - o[2] }, { x: e[0] - o[0] - dx, z: 0 });
  e[0] = o[0] + dx + room.x;
}

export function cabDrop(seated: number) {
  const t = Math.min(1, Math.max(0, (seated - DOWN) / (SILL - DOWN)));
  return 1 - t * t * (3 - 2 * t);
}
