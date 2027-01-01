import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

export function ledStep(body: Body, from: V3, at: V3): V3 | null {
  const f = body.floorAt(at.x, from.y + 0.35, at.z, 0.75);
  if (!f || !body.free(at.x, f.y, at.z, GROUP.static | GROUP.prop | GROUP.vehicle)) return null;
  return { x: at.x, y: f.y, z: at.z };
}
