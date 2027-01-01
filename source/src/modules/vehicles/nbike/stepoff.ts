import { Object3D } from 'three';
import type { Road } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';

const STAYED = 15;
const EDGE = 0.5;
const street = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.tunnel;

export interface Off {
  steer: number;
  came: number; ridden: number;
  left: number; right: number;
}

export function offSide(o: Off) {
  if (Math.abs(o.steer) >= 0.5) return -Math.sign(o.steer);
  if (Math.max(o.left, o.right) > 0 && Math.abs(o.left - o.right) > EDGE) return o.left < o.right ? -1 : 1;
  return o.came && o.ridden < STAYED ? o.came : -1;
}

export function markOff(ctx: Ctx, v: Car, came: number, from: { x: number; z: number }) {
  const { x, z } = v.position, [fx, fz] = yawForward(v.yaw), reach = v.size.x / 2 + 0.6;
  const h = ctx.geo.nearestRoad(x, z, 14, street);
  const inside = (s: number) => {
    if (!h) return -9;
    const px = x - fz * reach * s - h.x, pz = z + fx * reach * s - h.z;
    return h.road.width / 2 - Math.abs(px * -h.dz + pz * h.dx);
  };
  const side = offSide({ steer: ctx.input.axis('right', 'left'), came, ridden: Math.hypot(x - from.x, z - from.z), left: inside(-1), right: inside(1) });
  const a = new Object3D();
  a.name = 'anchor_exit'; a.position.x = side;
  v.object.add(a);
  return () => a.removeFromParent();
}
