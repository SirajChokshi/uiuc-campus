import { clamp } from '../path.ts';

export function recklessness(speed: number, limit: number, slip: number, across: number, wrongWay: boolean) {
  if (speed < 6) return 0;
  const fast = clamp((speed - limit * 1.25 - 2) / 9, 0, 1);
  const wild = clamp((across - 0.4) * 1.6, 0, 0.8) * clamp((speed - 10) / 8, 0, 1);
  const wrong = wrongWay ? 0.5 + clamp((speed - 8) / 20, 0, 0.5) : 0;
  return clamp(Math.max(fast, clamp(slip * 1.1, 0, 1), wild, wrong) + (fast > 0 ? 0.3 * Math.max(wild, slip) : 0), 0, 1);
}
