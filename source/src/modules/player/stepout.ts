import { GROUP } from '../../core/physics.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { memberOf, type Body } from './body.ts';
import { sunkLevel } from './nbridge1/wetexit.ts';
import { lowWall } from './entry-awkward/lowwall.ts';

const STILL = GROUP.ground | GROUP.static | GROUP.prop;
const UP = 0.5, DOWN = 1;

export function stepOut(body: Body, v: Vehicle) {
  const sunk = sunkLevel(v, UP, DOWN);
  if (sunk) return sunk;
  const { x, y, z } = v.position, q = v.object.quaternion;
  const ux = q ? 2 * (q.x * q.y - q.w * q.z) : 0, uy = q ? 1 - 2 * (q.x * q.x + q.z * q.z) : 1, uz = q ? 2 * (q.y * q.z + q.w * q.x) : 0;
  const upright = uy > 0.8;
  const under = body.floorAt(x, y + 0.6, z, 2, STILL);
  const base = under && (!upright || Math.abs(under.y - y) < 0.6) ? under.y : y;
  return (px: number, pz: number, f: NonNullable<ReturnType<Body['floorAt']>>) => {
    if (memberOf(f.collider, GROUP.vehicle | GROUP.resting)) return false;
    const level = upright ? base - (ux * (px - x) + uz * (pz - z)) / uy : base;
    return f.y - level < UP && level - f.y < DOWN && !lowWall(body, v, base, px, f.y, pz);
  };
}
