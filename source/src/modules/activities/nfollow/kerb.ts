import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable, type Geo } from '../../../core/geo.ts';

const street = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.tunnel;

export function inLane(geo: Geo | undefined, me: XZ, q: XZ, hx: number, hz: number, moving: boolean) {
  if (!geo) return false;
  const hit = geo.roadsNear(q[0], q[1], 20, street).find((h) => h.dist < h.road.width / 2 + 0.4);
  if (!hit || (moving && Math.abs(hit.dx * hx + hit.dz * hz) < 0.6)) return false;
  return !geo.roadsNear(me[0], me[1], 20, street).some((h) => h.dist < h.road.width / 2);
}

export const offLane = (lead: number, side: number): [number, number][] => [[lead + 2.4, -side], [lead + 0.8, -side * 1.7], [lead + 4.4, -side * 0.8], [lead + 1.5, side * 0.5]];
