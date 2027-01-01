import type { Car } from '../vehicle.ts';

const STEEP = 0.2;

export function hillBrake(v: Car, now: number) {
  if (!v.used || !(v.leftAt > 0) || v.leftAt === Infinity || v.spec.two || Math.abs(v.speed) > 3 || now - v.lastCrash < 2) return 0.5;
  const q = v.curQ, rise = Math.abs(2 * (q.y * q.z - q.w * q.x));
  return rise > STEEP * Math.sqrt(Math.max(0, 1 - rise * rise)) ? 1 : 0.5;
}
