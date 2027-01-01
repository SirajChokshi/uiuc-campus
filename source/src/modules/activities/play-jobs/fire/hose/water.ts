import { clamp, mix } from '../../../packs/jobs/rules.ts';

export type Nozzle = 'jet' | 'wide';

export const SPREAD = 7.5, MOST_BESIDE = 3;
export const WIDE_MAIN = 0.75, WIDE_BESIDE = 0.55;
export const WIDE_SOAK = 1.4;
export const WIDE_THIRST = 0.35;
export const FAR = 27;

const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a));

export function jetAt(d: number) {
  return d < 22 ? mix(1.15, 1, ramp(d, 10, 22)) : mix(1, 0.8, ramp(d, 22, 34));
}

export const wideAt = (d: number) => mix(1.15, 1, ramp(d, 8, 16)) * mix(1, 0.45, ramp(d, 20, 34));

export const steadiness = (speed: number) => mix(1, 0.7, ramp(Math.abs(speed), 4, 14));

export function strength(n: Nozzle, d: number, speed: number, lit: boolean) {
  const k = steadiness(speed);
  if (n === 'jet') return jetAt(d) * k;
  return wideAt(d) * k * (lit ? WIDE_MAIN : WIDE_SOAK);
}

export function splash(d: number, speed: number, gap: number) {
  return wideAt(d) * steadiness(speed) * mix(1.15, 0.85, ramp(gap, 2, SPREAD)) * WIDE_BESIDE;
}
