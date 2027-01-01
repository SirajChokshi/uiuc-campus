import { clamp, ramp } from './tune.ts';

export const stickTravel = (x: number) => (Math.sqrt(0.45 * 0.45 + 2.2 * Math.min(1, Math.abs(x))) - 0.45) / 1.1;

export const stickHelp = (x: number) => ramp(stickTravel(x), 0.35, 0.95);

export function cruiseShare(pull: number) {
  return pull >= 0.9 ? Infinity : 0.08 + 1.25 * Math.pow(clamp(pull, 0, 1), 1.1);
}

export const partDrive = (v: number, settle: number) => (settle < Infinity ? 1 - ramp(v, settle * 0.85, settle) : 1);

export const partDrag = (v: number, settle: number, coast: number) => Math.min(coast, Math.max(0, v - settle) * 0.5);
