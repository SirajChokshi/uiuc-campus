import { SpatialHash, wrapAngle } from '../../core/geo.ts';
import type { ParkingStall } from '../world/api.ts';
import type { Spot } from './parking.ts';

export const CELL = 32;
export const RESETTLE = 16;

export const cellOf = (x: number, z: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
const at = (s: { x: number; z: number }) => ({ minX: s.x, minZ: s.z, maxX: s.x, maxZ: s.z });

export function resettle(cars: readonly { car: Spot; yaw: number }[], painted: readonly ParkingStall[], fits: (s: Spot) => boolean): Map<string, Spot> {
  const out = new Map<string, Spot>(), grid = new SpatialHash<ParkingStall>(8), taken = new Set<ParkingStall>();
  for (const s of painted) grid.insert(s, at(s));
  for (const { car, yaw } of [...cars].sort((a, b) => (a.car.id < b.car.id ? -1 : 1))) {
    const turn = wrapAngle(car.yaw - yaw);
    const near = grid.query(car.x, car.z, RESETTLE).filter((s) => s.areaId === car.stall && !taken.has(s)).map((s) => ({ s, d: Math.hypot(s.x - car.x, s.z - car.z) }))
      .filter((q) => q.d <= RESETTLE).sort((a, b) => a.d - b.d || a.s.x - b.s.x || a.s.z - b.s.z);
    for (const { s } of near) {
      const moved = { ...car, x: s.x, z: s.z, yaw: s.yaw + turn };
      if (!fits(moved)) continue;
      taken.add(s); out.set(car.id, moved);
      break;
    }
  }
  return out;
}
