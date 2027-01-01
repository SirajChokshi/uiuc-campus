import type { Fuel } from './api.ts';

export interface FuelLook {
  height: number;
  temp: number;
  blue: number;
  rate: number;
  smoke: number;
  soot: number;
  embers: number;
  light: number;
  shimmer: number;
  bed: number;
}

export const FUELS: Record<Fuel, FuelLook> = {
  vehicle: { height: 1.7, temp: 0.75, blue: 0.03, rate: 1, smoke: 1.2, soot: 0.95, embers: 0.7, light: 1, shimmer: 1, bed: 0.7 },
  fuel: { height: 2.1, temp: 0.75, blue: 0.05, rate: 1, smoke: 1.3, soot: 1, embers: 0.2, light: 1.2, shimmer: 1.2, bed: 0.4 },
  battery: { height: 1.2, temp: 0.85, blue: 0.15, rate: 1.6, smoke: 1.3, soot: 0.55, embers: 1.2, light: 1, shimmer: 1, bed: 0.6 },
  trash: { height: 1.6, temp: 0.7, blue: 0.02, rate: 1, smoke: 1.1, soot: 0.85, embers: 1.1, light: 0.9, shimmer: 0.9, bed: 0.8 },
  building: { height: 1.8, temp: 0.7, blue: 0.02, rate: 0.9, smoke: 1.1, soot: 0.75, embers: 1.2, light: 1.1, shimmer: 1, bed: 0.8 },
  wood: { height: 1.5, temp: 0.72, blue: 0.03, rate: 1, smoke: 0.6, soot: 0.4, embers: 1.5, light: 1, shimmer: 0.9, bed: 1 },
  grease: { height: 1.9, temp: 0.8, blue: 0.03, rate: 1.1, smoke: 1.1, soot: 0.9, embers: 0.2, light: 1.1, shimmer: 1, bed: 0.3 },
  gas: { height: 1.6, temp: 0.85, blue: 0.7, rate: 1.8, smoke: 0.15, soot: 0.4, embers: 0.05, light: 0.8, shimmer: 1.2, bed: 0 },
  electric: { height: 1, temp: 0.8, blue: 0.4, rate: 1.5, smoke: 0.8, soot: 0.7, embers: 1.3, light: 0.8, shimmer: 0.7, bed: 0.4 },
  hearth: { height: 1, temp: 0.7, blue: 0.05, rate: 1.1, smoke: 0, soot: 0.3, embers: 0.4, light: 0.6, shimmer: 0.4, bed: 1 },
  candle: { height: 0.2, temp: 0.9, blue: 0.3, rate: 1.5, smoke: 0, soot: 0.5, embers: 0, light: 0.15, shimmer: 0.1, bed: 0 },
  flare: { height: 0.6, temp: 0.9, blue: 0, rate: 2, smoke: 0.5, soot: 0.2, embers: 1, light: 0.6, shimmer: 0.3, bed: 0 },
};
