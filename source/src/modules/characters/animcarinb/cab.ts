import type { Vehicle } from '../../vehicles/api.ts';

type P2 = { x: number; z: number };
type P3 = { x: number; y: number; z: number };

const LONG = 7;
const ROOM = 0.45;
const SILL = 0.62, DOWN = 0.12;

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export function cabDoor(v: Vehicle) {
  if (v.size.z < LONG) return false;
  const s = v.cabin?.seats[0];
  if (!s || s.yaw || Math.abs(s.at.x) < 0.2 || s.door.own === false) return false;
  const side = s.at.x < 0 ? 'left' : 'right';
  if (s.side !== side || !v.doorHinged?.[side]) return false;
  const d = v.doorFor?.('driver');
  return !!d && d.side === side && !d.row && Math.abs(d.center.z - s.at.z) < 0.8;
}

export function offCab(v: Vehicle, seat: P2, door: P2, room: Readonly<P2>): Readonly<P2> {
  if (!cabDoor(v)) return room;
  const side = Math.sign(door.x), panel = Math.abs(v.doorFor!('driver')!.center.x);
  const flank = Math.min(Math.max(panel, v.size.x / 2), panel + 0.4);
  const short = flank + ROOM - (seat.x + door.x + room.x) * side;
  return short > 0 ? { x: room.x + side * short, z: room.z } : room;
}

interface Climbing { phase: string; seated: number; seat: P3; outside: P3; at: P3 }

export function cabHeight(v: Vehicle, s: Climbing) {
  if (s.phase !== 'clip' || !cabDoor(v)) return;
  const ground = s.outside.y, top = s.seat.y;
  s.at.y = ground + (top - ground) * ease((s.seated - DOWN) / (SILL - DOWN));
}
