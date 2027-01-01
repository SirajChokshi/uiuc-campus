import type { V3 } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Car } from '../../../vehicles/vehicle.ts';
import { rearEngine, worksOf } from '../../../vehicles/wreck/smoke/heavy.ts';

export const rearEnd = (kind: string, l: number, seat?: number) => rearEngine(kind, l, seat ?? -l / 2);

export function engineEnd(v: Vehicle) {
  const s = (v as Car).spec;
  if (s?.l > 0) return worksOf(v as Car).rear ? 1 : -1;
  return rearEnd(v.kind, v.size.z, v.seat?.z) ? 1 : -1;
}

export function bend(v: Vehicle, x: number, z: number, out: V3) {
  const T = v.trailer, j = T?.joint.z;
  if (!T || j === undefined || z <= j) { out.x = x; out.z = z; return out; }
  const c = Math.cos(T.bend), s = Math.sin(T.bend), d = z - j;
  out.x = x * c + d * s; out.z = j + d * c - x * s;
  return out;
}

export function onBody(v: Vehicle, x: number, y: number, z: number, out: V3 = { x: 0, y: 0, z: 0 }) {
  bend(v, x, z, out);
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), bx = out.x, bz = out.z;
  out.x = v.position.x + bx * c + bz * s; out.y = v.position.y + y; out.z = v.position.z - bx * s + bz * c;
  return out;
}
