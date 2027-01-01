import type { Car } from '../vehicle.ts';

const MORE = new Set(['pickup', 'van', 'ambulance', 'truck']);
const HIGHEST = 1.15;

export const alsoHauls = (v: Car) => MORE.has(v.kind) && !v.spec.two && !v.trailer && (v.cabin?.seats[0]?.at.y ?? 9) <= HIGHEST;
export const haulSpeed = (_v: Car) => 3;
export const haulReach = (_v: Car) => 2.6;
export const stumbles = (_v: Car): readonly number[] => [1.6];
