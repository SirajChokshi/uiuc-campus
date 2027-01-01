import { GROUP, type Physics, type V3 } from '../../../core/physics.ts';
import type { Spec } from '../specs.ts';

const DOWN = { x: 0, y: -1, z: 0 }, o = { x: 0, y: 0, z: 0 };
export const GRIND = 4;

export function roofDrag(p: Physics, s: Spec, dt: number, pos: V3, up: V3, vel: V3) {
  const hs = Math.hypot(vel.x, vel.z);
  if (up.y > -0.5 || hs < 0.5 || Math.abs(vel.y) > 3) return;
  o.x = pos.x + up.x * s.h * 0.5; o.y = pos.y + up.y * s.h * 0.5; o.z = pos.z + up.z * s.h * 0.5;
  const reach = -up.y * s.h * 0.5 + Math.sqrt(Math.max(0, 1 - up.y * up.y)) * s.w * 0.5 + 0.25;
  const hit = p.raycast(o, DOWN, reach, GROUP.ground | GROUP.static);
  if (!hit || hit.normal.y < 0.6) return;
  const f = Math.max(0, hs - GRIND * dt) / hs;
  vel.x *= f; vel.z *= f;
}
