import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import { spawnGuard } from '../../../core/spawn-guard.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorsEntrance } from '../../interiors/api.ts';
import type { Arrival } from '../arrival.ts';
import { landingSpot } from '../util.ts';

export function refused(ctx: Ctx, [x, z]: XZ, y: number) {
  return !!spawnGuard(ctx).inside(x, Math.max(y, ctx.geo.height(x, z)), z, true);
}

export function shutOut(ctx: Ctx, e: InteriorsEntrance) {
  if (typeof e.doorY !== 'number' || !Number.isFinite(e.doorY)) return false;
  const floor = (x: number, z: number, y: number) => ctx.physics.raycast({ x, y: y + 0.6, z }, { x: 0, y: -1, z: 0 }, 1.2, GROUP.ground | GROUP.static)?.point.y;
  const hit = landingSpot(e.at, yawForward(Number.isFinite(e.yaw) ? e.yaw : 0), e.doorY, floor, (e as { doorReach?: number }).doorReach);
  return !!hit && refused(ctx, hit, e.doorY);
}

export const displaced = (ctx: Ctx, a: Arrival) => {
  const p = ctx.services.player.position;
  return Math.hypot(p.x - a.at[0], p.z - a.at[1]) > 0.5;
};

export async function faceBack(ctx: Ctx, a: Arrival): Promise<Arrival> {
  const P = ctx.services.player, { x, y, z } = P.position;
  const back = a.yaw ?? P.yaw, door: XZ = [a.at[0] - Math.sin(back) * 1.5, a.at[1] - Math.cos(back) * 1.5];
  const yaw = yawFromDir(door[0] - x, door[1] - z);
  await P.teleport(x, z, yaw, y);
  return { at: [x, z], yaw, y };
}
