import { GROUP, groups, RAPIER, type Physics, type RayHit, type V3 } from '../../../core/physics.ts';

const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

export function wheelRay(p: Physics, origin: V3, dir: V3, reach: number, mask: number): RayHit | null {
  const hit = p.raycast(origin, dir, reach, mask);
  if (!hit || hit.collider.collisionGroups() & GROUP.vehicle) return hit;
  const o = ray.origin, d = ray.dir;
  o.x = origin.x; o.y = origin.y; o.z = origin.z; d.x = dir.x; d.y = dir.y; d.z = dir.z;
  const next = p.world.castRayAndGetNormal(ray, reach, true, undefined, groups(GROUP.vehicle, mask));
  if (!next) return null;
  const t = next.timeOfImpact;
  return { dist: t, point: { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }, normal: next.normal, collider: next.collider, tag: p.tagOf(next.collider) };
}
