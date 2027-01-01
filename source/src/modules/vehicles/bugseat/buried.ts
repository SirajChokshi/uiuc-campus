import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';

const NEAR = 35;
const AGAIN = 1.5, LOOKS = 3;
const DOWN = { x: 0, y: -1, z: 0 };

let shape: RAPIER.Shape | undefined;

export function buried(physics: Physics, x: number, y: number, z: number, yaw: number) {
  const turn = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  if (physics.world.intersectionWithShape({ x, y: y + 0.8, z }, turn, (shape ??= new RAPIER.Cuboid(0.18, 0.3, 0.65)), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static))) return true;
  const [fx, fz] = yawForward(yaw);
  for (const a of [-0.6, 0, 0.6]) if (physics.raycast({ x: x + fx * a, y: y + 1.6, z: z + fz * a }, DOWN, 1.2, GROUP.static)) return true;
  return false;
}

interface Parked { position: { x: number; y: number; z: number }; yaw: number; spot: string | null; sheltered?: boolean }
const seen = new WeakMap<Parked, { n: number; at: number }>();

export function foundBuried(physics: Physics, v: Parked, d: number, now: number) {
  if (!v.spot || v.sheltered || d > NEAR) return false;
  let s = seen.get(v);
  if (!s) seen.set(v, (s = { n: 0, at: -Infinity }));
  if (s.n >= LOOKS || now - s.at < AGAIN) return false;
  s.n++; s.at = now;
  return buried(physics, v.position.x, v.position.y, v.position.z, v.yaw);
}
