import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Hull } from '../contact.ts';

const MARGIN = 3;
const REACH = 90;
const SLOWEST = 0.15;

interface Near { com: V3; shattered: boolean }
interface Striker extends Hull { v?: Vehicle; mass: number; bike: boolean; player: boolean; speed: number; contact: number }

const tv: V3 = { x: 0, y: 0, z: 0 };

export function onRails(s: Striker, v: Vehicle) {
  const speed = Math.abs(v.speed);
  if (!(speed >= SLOWEST)) return false;
  s.x = v.position.x; s.y = v.position.y; s.z = v.position.z;
  s.fx = -Math.sin(v.yaw); s.fz = -Math.cos(v.yaw);
  s.vx = s.fx * v.speed; s.vz = s.fz * v.speed; s.speed = speed;
  s.v = v; s.bike = false; s.player = false;
  s.hw = v.size.x / 2; s.hl = v.size.z / 2; s.top = v.size.y;
  s.mass = Math.max(500, v.body?.isValid() ? v.body.mass() || 1400 : 1400);
  s.contact = 0.55;
  return true;
}

export function eachCar<S extends Striker>(cars: readonly Vehicle[], skip: Vehicle | null, focus: V3, loose: readonly Near[], s: S, fill: (s: S, v: Vehicle) => boolean, each: (s: S, dt: number) => void, dt: number) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < loose.length; i++) {
    const t = loose[i];
    if (t.shattered) continue;
    const { x, z } = t.com;
    if (Math.abs(x - focus.x) > REACH || Math.abs(z - focus.z) > REACH) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  if (x0 > x1) return;
  for (let i = 0; i < cars.length; i++) {
    const v = cars[i], p = v.position, r = v.size.z / 2 + MARGIN;
    if (p.x < x0 - r || p.x > x1 + r || p.z < z0 - r || p.z > z1 + r || v === skip) continue;
    if (v.kind === 'bike' || v.kind === 'scooter') continue;
    const b = v.body;
    if (b && b.isValid() && b.isDynamic()) {
      if (b.isSleeping()) continue;
      const l = b.linvel(tv);
      if (Math.abs(l.x) + Math.abs(l.z) < SLOWEST || !fill(s, v)) continue;
    } else if (!v.kinematic || !onRails(s, v)) continue;
    each(s, dt);
  }
}
