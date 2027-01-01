import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';

const KNEE = 0.65;
const INSIDE = 0.4;

const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));

export function lowWall(body: Body, v: Vehicle, base: number, px: number, py: number, pz: number) {
  const { x, z } = v.position, [fx, fz] = yawForward(v.yaw), dx = px - x, dz = pz - z;
  const r = clamp(dz * fx - dx * fz, Math.max(0, v.size.x / 2 - INSIDE)), a = clamp(dx * fx + dz * fz, Math.max(0, v.size.z / 2 - INSIDE));
  const y = Math.max(base, py) + KNEE;
  return !body.clearLine({ x: x - fz * r + fx * a, y, z: z + fx * r + fz * a }, { x: px, y, z: pz }, GROUP.static);
}

export function lowWallAtDoor(body: Pick<Body, 'clearLine'>, edge: V3, at: V3) {
  const y = Math.max(edge.y, at.y) + KNEE;
  return !body.clearLine({ x: edge.x, y, z: edge.z }, { x: at.x, y, z: at.z }, GROUP.static);
}
