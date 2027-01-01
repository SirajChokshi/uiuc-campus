import type { VehicleKind } from '../vehicles/api.ts';
import type { Edge } from './graph.ts';

export interface Handling { acc: number; dec: number; gap: number; headway: number; top: number }

const CARS: Handling = { acc: 2.5, dec: 2.8, gap: 2.4, headway: 1.3, top: 40 };
const HANDLING: Partial<Record<VehicleKind, Handling>> = {
  sports: { acc: 3.2, dec: 3.2, gap: 2.2, headway: 1.1, top: 50 },
  pickup: { acc: 2.0, dec: 2.6, gap: 2.5, headway: 1.35, top: 38 },
  ambulance: { acc: 1.7, dec: 2.5, gap: 2.8, headway: 1.5, top: 35 },
  van: { acc: 1.9, dec: 2.6, gap: 2.5, headway: 1.4, top: 35 },
  truck: { acc: 1.2, dec: 2.2, gap: 3.2, headway: 1.7, top: 26 },
  bus: { acc: 1.1, dec: 2.0, gap: 3.0, headway: 1.7, top: 24 },
  firetruck: { acc: 1.3, dec: 2.4, gap: 3.0, headway: 1.6, top: 28 },
  police: { acc: 2.8, dec: 3.0, gap: 2.4, headway: 1.2, top: 50 },
  bike: { acc: 0.9, dec: 2.0, gap: 1.4, headway: 1.0, top: 6.5 },
  scooter: { acc: 1.2, dec: 2.2, gap: 1.4, headway: 0.9, top: 6 },
};
export const handling = (k: VehicleKind) => HANDLING[k] ?? CARS;

type Mix = [VehicleKind, number][];
const STREET: Mix = [['suv', 34], ['sedan', 27], ['pickup', 12], ['hatchback', 11], ['van', 7], ['sedan', 2.5], ['sports', 2.5], ['truck', 1.8], ['police', 1.4], ['ambulance', 0.3], ['firetruck', 0.15]];
const HOME: Mix = [['suv', 36], ['sedan', 28], ['pickup', 13], ['hatchback', 11], ['van', 8], ['sports', 1.5], ['sedan', 1], ['police', 0.8], ['truck', 0.6]];
export function pick<T>(mix: [T, number][], r: number): T {
  let t = r * mix.reduce((a, m) => a + m[1], 0);
  for (const [k, w] of mix) if ((t -= w) < 0) return k;
  return mix[0][0];
}

export function pickCar(e: Edge, hour: number, rng: () => number): VehicleKind {
  const kind = pick(e.rank >= 4 && e.laneW > 3 ? STREET : HOME, rng());
  return kind === 'truck' && (hour < 6 || hour > 19) && rng() < 0.8 ? 'suv' : kind;
}
export const pickBike = (e: Edge, rng: () => number): VehicleKind => (rng() < (e.rank >= 6 ? 0 : 0.3) ? 'scooter' : 'bike');

const CAR_DAY = [0.22, 0.17, 0.12, 0.08, 0.09, 0.16, 0.34, 0.7, 0.95, 0.8, 0.7, 0.78, 0.88, 0.82, 0.82, 0.9, 1, 1, 0.88, 0.74, 0.62, 0.52, 0.42, 0.31];
const BIKE_DAY = [0.12, 0.08, 0.05, 0.03, 0.03, 0.06, 0.18, 0.5, 0.95, 0.9, 0.85, 0.9, 1, 0.95, 0.95, 1, 1, 0.9, 0.7, 0.55, 0.42, 0.32, 0.24, 0.17];

export function dayFactor(hour: number, bike = false) {
  const t = bike ? BIKE_DAY : CAR_DAY, h = (((hour % 24) + 24) % 24) || 0, i = Math.floor(h), f = h - i;
  return t[i] * (1 - f) + t[(i + 1) % 24] * f;
}

export function weatherFactor(w: string, wet: number): [number, number, number] {
  const damp = (w === 'rain' ? 1 : w === 'storm' ? 1.3 : w === 'snow' ? 1.6 : w === 'fog' ? 0.6 : 0) || wet * 0.5;
  return [1 - 0.12 * damp, 1 + 0.35 * damp, damp > 0.7 ? 0.2 : damp > 0.3 ? 0.6 : 1];
}
