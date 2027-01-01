import type { Road } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Mover } from '../camrig/traffic.ts';

const WATCH = 30;

const street = (r: Road) => isDrivable(r) && r.kind !== 'service';

interface Roads { nearestRoad(x: number, z: number, r?: number, filter?: (r: Road) => boolean): { dist: number; road: Road } | undefined }

export function kerbGap(geo: Roads, vehicles: { near(x: number, z: number, r: number): readonly Mover[] } | undefined, x: number, z: number, at: V3) {
  let r = geo.nearestRoad(x, z, 20);
  if (r?.road.kind === 'service' && !r.road.bridge && !driving(vehicles?.near(at.x, at.z, WATCH))) r = geo.nearestRoad(x, z, 20, street);
  return r ? r.dist - r.road.width / 2 : 99;
}

function driving(near: readonly Mover[] | undefined) {
  if (near) for (let i = 0; i < near.length; i++) if (Math.abs(near[i].speed) > 0.5) return true;
  return false;
}
