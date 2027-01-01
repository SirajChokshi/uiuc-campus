
import { yawForward } from '../../../core/geo.ts';
import { plainDoor } from '../../../core/portal-doors.ts';
import type { Crossing } from '../../../core/portals.ts';
import type { Ctx } from '../../../core/types.ts';

let walked: 'up' | 'down' | null = null;

export function walkOn(by: 1 | -1, start: () => void) {
  walked = by > 0 ? 'up' : 'down';
  try { start(); } finally { walked = null; }
}

export const walkingOn = () => walked !== null;

export function stairCrossing(ctx: Ctx, buildingId: string | undefined): Crossing | null {
  if (!walked || buildingId === undefined) return null;
  const P = ctx.services.player, yaw = P.cameraYaw ?? P.yaw, [fx, fz] = yawForward(yaw), p = P.position;
  const door = plainDoor([p.x + fx * 1.4, p.z + fz * 1.4], p.y, yaw, { kind: 'open', width: 1.5, leaves: 2, finish: 'metal', color: 0x8a8478, climb: walked });
  return { way: 'within', space: 'generated', buildingId, door, glide: true };
}
