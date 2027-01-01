import type { V3 } from '../../../core/physics.ts';
import type { Car } from '../vehicle.ts';

export function standing(o: unknown): boolean {
  const car = o as Partial<Car> | undefined;
  if (!car?.spec || car.spec.two) return false;
  const u = car.chassis?.preVel;
  return (u ? Math.hypot(u.x, u.z) : Math.abs(car.speed ?? 0)) < 1;
}

export function scraped(sum: number, blow: number, came: V3, now: V3) {
  const lost = Math.hypot(came.x, came.z) - Math.hypot(now.x, now.z);
  return Math.min(sum, Math.max(sum - blow, blow, lost));
}
