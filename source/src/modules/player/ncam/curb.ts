import type { V3 } from '../../../core/physics.ts';
import type { Mover } from '../camrig/traffic.ts';

const REACH = 3;
const AHEAD = 1.2;

export function crowds(o: Mover & { readonly articulated?: boolean }, at: V3) {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = at.x - o.position.x, dz = at.z - o.position.z;
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const hw = o.size.x / 2 + (o.articulated ? o.size.z / 4 : 0), hl = o.size.z / 2 + (o.articulated ? 0.5 : 0);
  const roll = o.speed * AHEAD;
  const gx = Math.max(0, Math.abs(x) - hw), gz = Math.max(0, -hl - Math.max(0, roll) - z, z - hl - Math.max(0, -roll));
  return gx * gx + gz * gz < REACH * REACH;
}
