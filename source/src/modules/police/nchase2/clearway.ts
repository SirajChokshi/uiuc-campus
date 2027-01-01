
import { yawForward } from '../../../core/geo.ts';
import { overlap, type Body, type Driver } from '../driver.ts';
import type { Obstacles } from '../nav.ts';
import type { Ground } from '../tactics/pacer.ts';

export function clearWay(d: Driver, g: Ground, bodies: readonly Body[], obs?: Pick<Obstacles, 'clear'>, street = true) {
  const [fx, fz] = yawForward(d.yaw), reach = 2 + Math.max(0, d.speed) * 0.6;
  const x = d.x + fx * (reach + d.hl), z = d.z + fz * (reach + d.hl);
  if ((street && !g.street(x, z)) || (obs && !obs.clear(d.x, d.z, x, z, d.hw, false))) return false;
  for (const b of bodies) {
    const ox = b.x - d.x, oz = b.z - d.z, a = ox * fx + oz * fz;
    if (a < 0 || a > reach + d.hl + b.hl || Math.abs(-ox * fz + oz * fx) > d.hw + b.hl + 0.5) continue;
    if (b.vx * fx + b.vz * fz > d.speed) continue;
    for (let k = 0.5; k <= reach; k += 1.5) if (overlap(d.x + fx * k, d.z + fz * k, fx, fz, d.hw + 0.2, d.hl, b)) return false;
  }
  return true;
}
