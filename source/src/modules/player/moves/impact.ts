import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Impact { knock: boolean; vx: number; vy: number; vz: number; damage: number; down: number; spin: number }

export function vehicleImpact(speed: number, small: boolean, ax: number, az: number, ox: number, oz: number, edge: number, heavy = 1): Impact {
  const glance = clamp((edge - 0.75) / 0.4, 0, 1);
  const force = speed * (small ? 0.45 : heavy) * (1 - glance * 0.4);
  const push = Math.min(speed, 18);
  if (force < 5) {
    const k = clamp(2.5 + speed * 0.35, 2.5, 5);
    return {
      knock: false, vx: (ox * 1.2 + ax * 0.25) * k, vy: 0, vz: (oz * 1.2 + az * 0.25) * k,
      damage: small ? clamp(speed * 0.6, 2, 8) : clamp((speed - 2) * 1.5, 2, 10), down: 0, spin: 0,
    };
  }
  const fwd = push * (0.55 - glance * 0.25), side = push * (0.45 + glance * 0.3);
  return {
    knock: true, vx: ax * fwd + ox * side, vz: az * fwd + oz * side, vy: clamp(1.5 + push * 0.28, 2.5, 6.5),
    damage: small ? speed : (speed - 2) * 3 * (1 - glance * 0.4),
    down: clamp(1.5 + push * 0.07, 1.6, 2.6), spin: 4 + push * 0.5,
  };
}

export function collision(car: Vehicle, f: V3): Impact | null {
  let sp = Math.abs(car.speed);
  const [fx, fz] = yawForward(car.yaw), dir = car.speed < 0 ? -1 : 1;
  let ax = fx * dir, az = fz * dir;
  if (car.body?.isValid() && car.body.isDynamic()) {
    const l = car.body.linvel(), v = Math.hypot(l.x, l.z);
    if (v > 3.5) { sp = v; ax = l.x / v; az = l.z / v; }
  }
  if (sp < 3.5) return null;
  const dx = f.x - car.position.x, dz = f.z - car.position.z, dy = f.y - car.position.y;
  if (dy < -1.5 || dy > car.size.y - 0.3) return null;
  const len = Math.abs(ax * fx + az * fz), wid = Math.abs(fx * az - fz * ax);
  const hl = (car.size.z * len + car.size.x * wid) / 2, hw = (car.size.x * len + car.size.z * wid) / 2;
  const rx = -az, rz = ax, ahead = dx * ax + dz * az, side = dx * rx + dz * rz;
  if (Math.abs(side) > hw + 0.35 || ahead < hl * 0.3 || ahead > hl + 0.45 + sp / 30) return null;
  const out = side >= 0 ? 1 : -1;
  const hit = vehicleImpact(sp, car.kind === 'bike' || car.kind === 'scooter', ax, az, rx * out, rz * out, Math.abs(side) / hw, car.size.z > 7 ? 1.3 : 1);
  hit.spin *= out * 0.35;
  return hit;
}
