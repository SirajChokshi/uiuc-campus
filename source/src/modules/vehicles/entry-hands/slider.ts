import type { DoorPlan } from '../dooranim/layout.ts';
import type { Car } from '../vehicle.ts';

export const stagesThrough = (v: Car, p: DoorPlan) => !p.slide || (v.kind === 'van' && !p.row);

export function slid<T extends { x: number; z: number }>(p: DoorPlan, open: number, x: number, z: number, o: T): T {
  const k = Math.min(1, open / 0.25);
  o.x = x + p.side * (p.out ?? 0.1) * k * k * (3 - 2 * k);
  o.z = z + p.slide * Math.min(1, Math.max(0, (open - 0.12) / 0.88));
  return o;
}
