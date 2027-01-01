import type { Vehicle } from '../api.ts';

type P2 = { x: number; z: number };
interface Officer { position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown } }

export const CREW_SEEN = 60;
const NEAR = 20;

const near = { x: 0, z: 0 };

export function climbOutAnyway<O extends Officer>(o: O, v: Vehicle, eye: P2, alone: boolean, free: (x: number, z: number, r: number) => boolean, climb: (eye: P2, free: (x: number, z: number) => boolean) => boolean) {
  const dx = eye.x - v.position.x, dz = eye.z - v.position.z, d = Math.hypot(dx, dz);
  if (d > CREW_SEEN || Math.abs(v.speed) > 3) return false;
  const k = d > NEAR ? NEAR / d : 1;
  near.x = v.position.x + dx * k; near.z = v.position.z + dz * k;
  const roomy = (x: number, z: number) => free(x, z, 0.3), tight = (x: number, z: number) => free(x, z, 0.2);
  if (climb(near, roomy) || climb(near, tight)) return true;
  if (!alone) return false;
  const { x, y, z } = o.position, c = Math.cos(v.yaw), s = Math.sin(v.yaw), lx = (x - v.position.x) * c - (z - v.position.z) * s;
  o.position.set(x - 2 * lx * c, y, z + 2 * lx * s);
  if (climb(near, tight)) return true;
  o.position.set(x, y, z);
  return false;
}

export function spareSeats(v: Vehicle, index: number, taken: readonly number[]) {
  return (v.cabin?.seats ?? []).filter((s) => s.index !== index && !taken.includes(s.index)).map((s) => s.index);
}
