import { GROUP, groups, RAPIER, type Physics, type RayHit } from '../../../core/physics.ts';

interface Treads { treadAt?(x: number, y: number, z: number): number | null }

const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const FLOORS = groups(GROUP.all, GROUP.ground | GROUP.static);

export function onTread(ph: Physics, hit: RayHit, x: number, z: number, c: { y: number; nx: number; ny: number; nz: number }) {
  if (c.ny > 0.995) return;
  const y = (hit.tag?.ref as Treads | undefined)?.treadAt?.(x, c.y, z);
  if (y === null || y === undefined) return;
  ray.origin.x = x; ray.origin.y = c.y + 0.01; ray.origin.z = z;
  const under = ph.world.castRayAndGetNormal(ray, y > -Infinity ? ray.origin.y - y : 0.4, true, undefined, FLOORS, hit.collider);
  if (under && under.normal.y >= 0.6) { c.y = ray.origin.y - under.timeOfImpact; c.nx = under.normal.x; c.ny = under.normal.y; c.nz = under.normal.z; }
  else if (y > -Infinity) { c.y = y; c.nx = 0; c.ny = 1; c.nz = 0; }
}
