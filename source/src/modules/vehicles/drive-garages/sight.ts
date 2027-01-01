import type { GarageFloor } from '../../buildings/api.ts';

const MARGIN = 6;

export function seesIn(f: GarageFloor, x: number, z: number) {
  const a = x - f.at[0], c = z - f.at[1], o = a * f.dir[0] + c * f.dir[1], s = c * f.dir[0] - a * f.dir[1];
  if (o > f.o0 - MARGIN && o < f.o1 + MARGIN && s > f.s0 - MARGIN && s < f.s1 + MARGIN) return true;
  for (const b of f.bays) if ((x - b.at[0]) * b.dir[0] + (z - b.at[1]) * b.dir[1] < b.depth + MARGIN) return true;
  return false;
}

export const floors = new WeakMap<object, GarageFloor>();

export function walledOff(v: { spot: string | null }, eye: { x: number; z: number }) {
  if (!v.spot) return false;
  const f = floors.get(v);
  return !!f && !seesIn(f, eye.x, eye.z);
}
