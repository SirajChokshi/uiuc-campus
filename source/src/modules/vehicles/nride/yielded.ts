import type { V3 } from '../../../core/physics.ts';
import type { Car } from '../vehicle.ts';

export function felt(force: number, o: Car | undefined, before: V3, after: V3) {
  if (!o?.spec?.two || o.driver !== 'none' || o.kinematic || !o.chassis) return force;
  return Math.min(force, Math.hypot(after.x - before.x, after.z - before.z));
}
