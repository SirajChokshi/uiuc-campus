import type { VehicleKind } from './api.ts';
import { TUNES, type Tune } from './handling/profiles.ts';

export interface Spec {
  name: string;
  w: number; h: number; l: number;
  mass: number;
  r: number; tw: number;
  axles: number[];
  accel: number; top: number; brake: number;
  grip: number;
  steer: number;
  tough: number;
  two?: boolean;
  joint?: number;
  emergency?: boolean;
  color?: string;
  seat: [number, number, number];
  tune?: Tune;
}

const car = { w: 1.84, h: 1.45, l: 4.85, mass: 1500, r: 0.34, tw: 0.23, axles: [-1.47, 1.36], accel: 5.4, top: 48, brake: 11, grip: 1.25, steer: 0.6, tough: 1, seat: [-0.38, 0.5, 0.05] as [number, number, number] };
const suv = { ...car, w: 1.94, h: 1.72, l: 4.8, mass: 1900, r: 0.38, tw: 0.25, axles: [-1.45, 1.4], accel: 4.8, top: 45, brake: 10.4, grip: 1.15, tough: 0.85, seat: [-0.4, 0.72, 0.05] as [number, number, number] };

export const SPECS: Record<VehicleKind, Spec> = {
  sedan: { ...car, name: 'Sedan' },
  hatchback: { ...car, name: 'Hatchback', w: 1.78, h: 1.48, l: 4.15, mass: 1250, r: 0.32, tw: 0.21, axles: [-1.28, 1.34], accel: 5.7, top: 43, brake: 11.2, grip: 1.28, steer: 0.63, tough: 1.1, seat: [-0.37, 0.52, 0.1] },
  suv: { ...suv, name: 'SUV' },
  pickup: { ...suv, name: 'Pickup', w: 2.02, h: 1.92, l: 5.8, mass: 2400, r: 0.42, tw: 0.28, axles: [-1.95, 1.7], accel: 4.9, top: 43, brake: 9.8, grip: 1.1, tough: 0.7, seat: [-0.42, 0.95, -0.35] },
  van: { ...suv, name: 'Van', w: 2.02, h: 2.45, l: 5.6, mass: 2600, r: 0.37, axles: [-1.9, 1.75], accel: 4, top: 38, brake: 9.5, grip: 1.05, tough: 0.8, seat: [-0.45, 1.0, -1.05] },
  sports: { ...car, name: 'Sports car', w: 1.94, h: 1.24, l: 4.5, mass: 1400, r: 0.35, tw: 0.28, axles: [-1.35, 1.32], accel: 8.8, top: 68, brake: 13.5, grip: 1.55, steer: 0.58, seat: [-0.38, 0.38, 0.25] },
  taxi: { ...car, name: 'Sedan', accel: 5.9, top: 47, brake: 10.2, grip: 1.18, tough: 0.85 },
  police: { ...suv, name: 'Police SUV', w: 1.98, h: 1.78, l: 5.0, mass: 2100, axles: [-1.55, 1.48], accel: 6.6, top: 58, brake: 12, grip: 1.4, tough: 0.6, emergency: true, color: '#e6e8ea' },
  ambulance: { ...suv, name: 'Ambulance', w: 2.3, h: 2.8, l: 6.6, mass: 4500, r: 0.42, tw: 0.28, axles: [-2.35, 1.6], accel: 4.2, top: 42, brake: 9.5, grip: 1.05, steer: 0.62, tough: 0.6, emergency: true, color: '#e8e8e4', seat: [-0.5, 1.15, -1.45] },
  firetruck: { ...car, name: 'Fire truck', w: 2.5, h: 3.1, l: 9.6, mass: 9000, r: 0.52, tw: 0.36, axles: [-3.2, 2.4], accel: 3.5, top: 36, brake: 8.5, grip: 0.95, steer: 0.62, tough: 0.35, emergency: true, color: '#b3120f', seat: [-0.65, 1.45, -3.7] },
  bus: { ...car, name: 'Bus', w: 2.58, h: 3.3, l: 12.4, mass: 10000, r: 0.5, tw: 0.32, axles: [-3.75, 3.4], accel: 2.6, top: 30, brake: 8, grip: 0.9, steer: 0.7, tough: 0.4, color: '#e9eae8', seat: [-0.75, 1.05, -5.2] },
  truck: { ...car, name: 'Box truck', w: 2.45, h: 3.4, l: 8.2, mass: 6500, r: 0.46, tw: 0.3, axles: [-3.0, 2.2], accel: 3.3, top: 34, brake: 8.5, grip: 0.95, steer: 0.62, tough: 0.5, seat: [-0.55, 1.3, -2.2] },
  bike: { ...car, name: 'Bike', w: 0.62, h: 1.1, l: 1.8, mass: 180, r: 0.32, tw: 0.06, axles: [-0.58, 0.56], accel: 3.0, top: 10, brake: 6, grip: 0.9, steer: 0.6, tough: 0.6, two: true, color: '#12a89a', seat: [0, 0.955, 0.22] },
  scooter: { ...car, name: 'Scooter', w: 0.6, h: 1.15, l: 1.5, mass: 180, r: 0.18, tw: 0.08, axles: [-0.56, 0.54], accel: 2.8, top: 9, brake: 6, grip: 0.9, steer: 0.6, tough: 0.6, two: true, color: '#12a89a', seat: [0, 0.825, 0.24] },
};

export const KINDS = Object.keys(SPECS) as VehicleKind[];
for (const k of KINDS) if (k !== 'bike' && k !== 'scooter') SPECS[k].tune = TUNES[k];

export const PAINTS = ['#d9dadb', '#d9dadb', '#e4e2dc', '#d9dadb', '#141518', '#141518', '#1b1c1f', '#5c6066', '#6e7278', '#4a4e54', '#9a9da1', '#a7aaad', '#1d3a6e', '#234f8f', '#16243f', '#8c1515', '#a3201c', '#5a1418', '#2f4a3a', '#8a7a62', '#c2541a'];
export const SPORT_PAINTS = ['#b80f14', '#e0a000', '#e2571e', '#1f55c4', '#e8e8e8', '#15161a', '#2d7a3a', '#7d8288'];
export const TRUCK_PAINTS = ['#dcdcdc', '#dcdcdc', '#23406e', '#8a1c1c', '#2f5a3c'];

export const halfTrack = (s: Spec) => (s.two ? 0 : s.w / 2 - s.tw / 2 - 0.03);
