import { ease, mix } from '../jumpb/arc.ts';

export const LEAP = 6;

export const promptWindup = (windup: number, speed: number) => Math.min(windup, mix(0.16, 0.12, ease(2, 7, speed)));

export const steerRate = (speed: number) => mix(1.4, 1.0, ease(2, 7.5, speed));
export const steerMost = (speed: number) => mix(0.7, 0.55, ease(1.6, 4, speed));

export const GAIN = 3, SHED = 5.5, TRIM_MOST = 2.6;

export const DRIFT = 2, DRIFT_RATE = 5;

export const HOLD_ON = 1.0;
