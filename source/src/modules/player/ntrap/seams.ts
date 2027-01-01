import type { RAPIER } from '../../../core/physics.ts';

const NUDGE = 0.004;

export function castDown(world: RAPIER.World, ray: RAPIER.Ray, far: number, flags: number, mask: number, pred: (c: RAPIER.Collider) => boolean) {
  const hit = world.castRay(ray, far, true, flags, mask, undefined, undefined, pred);
  if (hit) return hit;
  ray.origin.x += NUDGE; ray.origin.z += NUDGE * 0.7;
  return world.castRay(ray, far, true, flags, mask, undefined, undefined, pred);
}
