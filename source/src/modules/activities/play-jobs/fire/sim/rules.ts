import { clamp } from '../../../packs/jobs/rules.ts';

export const FREE_AT = 0.4;
export const SOAK = 1;
export const OUT_AT = 0.06, REGROW = 0.03;
export const SLOW = { victim: 0.5, stakes: 0.5, hazard: 0.3 } as const;
export const SURGE_WET = 0.8;

export const creep = (heat: number) => (0.6 + 0.4 * heat) * 1.05;

export const leastFuse = (cost: number, slow: number, spots = 1) => Math.max(1.5, cost * slow + 1 + 0.6 * (spots - 1));
export const leastHazard = (cost: number, tough: number) => Math.max(2, Math.min(cost + 1, SOAK * SLOW.hazard + 1.8 + REGROW * Math.min(tough, 20) * 3));
export const LEAST_EVERY = 2.5;

export function callScore(setbacks: number, spare: number) {
  const s = Number.isFinite(setbacks) ? Math.max(0, setbacks) : 0, left = Number.isFinite(spare) ? spare : 0;
  const kept = 1 / (1 + 0.75 * s);
  return clamp(0.65 * kept + 0.35 * clamp(left / 0.25) * (s ? 0.35 + 0.65 * kept : 1));
}
