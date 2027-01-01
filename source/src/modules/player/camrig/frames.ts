import type { VehicleKind } from '../../vehicles/api.ts';

export interface Frame {
  base: number;
  perLength: number;
  perHeight: number;
  pivot: (h: number) => number;
  pitch: number;
  fov: number;
  rush: number;
  full: number;
  stretch: number;
  slow: number;
  quick: number;
  drift: number;
  calm?: boolean;
  lead: (l: number) => number;
}

const CAR: Frame = {
  base: 2.3, perLength: 0.7, perHeight: 0.35, pivot: (h) => Math.max(1.2, h * 0.95), pitch: 0.14,
  fov: 58, rush: 6, full: 44, stretch: -0.2, slow: 0.34, quick: 0.3, drift: 1, calm: true, lead: (l) => Math.min(l * 0.25, 1.2),
};
const SPORT: Frame = { ...CAR, base: 2.1, perHeight: 0.3, pivot: (h) => Math.max(1.1, h * 0.92), pitch: 0.125, fov: 59, rush: 6.5, full: 52, slow: 0.33, quick: 0.29 };
const TALL: Frame = { ...CAR, base: 2.4, perHeight: 0.5, pivot: (h) => h * 0.92, pitch: 0.155, rush: 5.5, full: 42, stretch: -0.2, slow: 0.35, quick: 0.31 };
const PATROL: Frame = { ...TALL, base: 2.3, pitch: 0.145, rush: 6, full: 48, quick: 0.3 };
const VAN: Frame = { ...TALL, base: 2.5, perHeight: 0.55, pivot: (h) => h * 0.88, pitch: 0.155, rush: 5, full: 38, stretch: -0.15, slow: 0.37, quick: 0.33, drift: 0.8 };
const HEAVY: Frame = {
  ...VAN, base: 2.6, perLength: 0.75, perHeight: 0.5, pivot: (h) => h * 0.9, pitch: 0.14, rush: 4.5, full: 34, stretch: 0.2,
  slow: 0.4, quick: 0.36, drift: 0.5,
};
const CYCLE: Frame = {
  base: 2.3, perLength: 0.8, perHeight: 0, pivot: () => 1.42, pitch: 0.16,
  fov: 58, rush: 7, full: 13, stretch: 0, slow: 0.28, quick: 0.2, drift: 0.4, lead: (l) => l * 0.3,
};

const FRAMES: Record<VehicleKind, Frame> = {
  sedan: CAR, taxi: CAR, hatchback: { ...CAR, base: 2.45 }, sports: SPORT,
  suv: TALL, pickup: TALL, police: PATROL,
  van: VAN, ambulance: VAN,
  firetruck: HEAVY, truck: HEAVY, bus: HEAVY,
  bike: CYCLE, scooter: { ...CYCLE, base: 2.2, pivot: () => 1.38, pitch: 0.15 },
};

export const frameFor = (kind: VehicleKind, length: number): Frame => FRAMES[kind] ?? (length < 2.8 ? CYCLE : length > 7 ? HEAVY : CAR);
