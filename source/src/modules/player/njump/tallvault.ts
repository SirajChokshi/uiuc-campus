import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FILTER = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const GRACE = 0.2;
const RAISED = 0.4;
const LOOK = 3;

function floor(physics: Physics, x: number, y: number, z: number) {
  ray.origin = { x, y, z };
  const h = physics.world.castRay(ray, LOOK, true, NO_SENSORS, FILTER);
  return h && h.timeOfImpact > 0 ? y - h.timeOfImpact : null;
}

export function tooTall(physics: Physics, f: V3, dir: V3, near: number, far: number, top: number, most: number) {
  const limit = most + GRACE;
  if (top - f.y > limit) return true;
  const d = Math.max(0, near - 0.3);
  const a = floor(physics, f.x, f.y + 0.1, f.z), b = floor(physics, f.x + dir.x * d, f.y + 0.1, f.z + dir.z * d);
  if (a === null && b === null) return false;
  const foot = Math.max(a ?? -Infinity, b ?? -Infinity);
  const over = top - foot - limit;
  if (over <= 0) return false;
  if (over > RAISED) return true;
  const e = far + 0.6, beyond = floor(physics, f.x + dir.x * e, top + 0.2, f.z + dir.z * e);
  return beyond === null || over > Math.min(RAISED, Math.max(0, beyond - foot));
}
