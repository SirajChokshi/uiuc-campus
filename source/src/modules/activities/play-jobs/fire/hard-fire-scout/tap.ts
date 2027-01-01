import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Stop } from '../../../packs/jobs/roads.ts';
import type { Sites } from '../../../sites.ts';
import { isStreet } from '../scout/streets.ts';

export const TAP_REACH = 36;
const BACK = 20;

const ahead = (s: Stop, p: XZ) => -(p[0] - s.center[0]) * Math.sin(s.yaw) - (p[1] - s.center[1]) * Math.cos(s.yaw);
const beside = (s: Stop, p: XZ) => (p[0] - s.center[0]) * Math.cos(s.yaw) - (p[1] - s.center[1]) * Math.sin(s.yaw);

export function handy(sites: Sites, stop: Stop, hookup: XZ): boolean {
  const d = dist(stop.center, hookup);
  if (d > TAP_REACH) return false;
  if (stop.oneway && ahead(stop, hookup) < -BACK) return false;
  if (Math.abs(beside(stop, hookup)) <= Math.max(6, stop.width * 0.6)) return true;
  const here = sites.geo.nearestRoad(stop.center[0], stop.center[1], 8, isStreet), there = sites.geo.nearestRoad(hookup[0], hookup[1], 10, isStreet);
  if (!here || !there) return d < 16;
  if (here.road !== there.road && (!here.road.name || here.road.name !== there.road.name)) return false;
  if (here.road !== there.road && here.road.oneway && there.road.oneway && here.dx * there.dx + here.dz * there.dz < 0) return false;
  const mid: XZ = [(stop.center[0] + hookup[0]) / 2, (stop.center[1] + hookup[1]) / 2];
  return sites.geo.roadsNear(mid[0], mid[1], 12, isStreet).some((h) => h.dist < h.road.width / 2 + 1);
}

export function tapOffsets(stop: Stop, offsets: readonly number[]): readonly number[] {
  return stop.oneway ? [...offsets.filter((u) => u > 0), ...offsets.filter((u) => u <= 0)] : offsets;
}
