import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';

const ROOM = new RAPIER.Capsule(1.76 / 2 - 0.27 - 0.05, 0.25), LIFT = 1.76 / 2 + 0.03 + 0.08;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };

export function doorFree(physics: Physics | undefined, body: Body, v: Vehicle, w: V3, fl: { y: number }): boolean {
  if (body.free(w.x, fl.y, w.z)) return true;
  const own = v.body;
  if (!physics?.world || !own?.isValid() || !body.free(w.x, fl.y, w.z, GROUP.ground | GROUP.static | GROUP.ped | GROUP.prop)) return false;
  return !physics.world.intersectionWithShape({ x: w.x, y: fl.y + LIFT, z: w.z }, UPRIGHT, ROOM, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.player, GROUP.vehicle), undefined, own);
}
