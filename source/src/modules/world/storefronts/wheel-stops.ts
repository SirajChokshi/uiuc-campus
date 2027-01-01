import type { XZ } from '../../../core/data.ts';
import type { Station } from '../fuel/plan.ts';
import { clamp, dist, edgeDist, inRing } from '../util.ts';

export const WHEEL_STOPS: Record<string, number> = { 'circle-k-3': 0xd8a520 };

export const STOP = { length: 1.8, depth: 0.2, height: 0.13 };
export const OVERHANG = 0.6;

export interface WheelStop { at: XZ; inset: number; fx: number; fz: number; half: number; color: number }

export function wheelStops(s: Station): (WheelStop | undefined)[] {
  const color = WHEEL_STOPS[s.id];
  return s.stalls.flatMap(({ from, to, count, depth, skew = 0 }) => {
    const len = dist(from, to), length = Math.hypot(depth, skew);
    if (!(len > 0) || !(count > 0) || !depth) return [];
    const tx = (to[0] - from[0]) / len, tz = (to[1] - from[1]) / len, pitch = len / count;
    const fx = (tx * skew - tz * depth) / length, fz = (tz * skew + tx * depth) / length;
    const half = Math.min(STOP.length, (pitch * Math.abs(depth)) / length - 0.6) / 2;
    const lean = Math.abs(skew / depth);
    const inset = clamp(0.75 + lean, 0.75, 1.5);
    return Array.from({ length: count }, (_, i): WheelStop | undefined => {
      if (color === undefined || half < 0.5) return undefined;
      const u = pitch * (i + 0.5), at: XZ = [from[0] + tx * u + fx * inset, from[1] + tz * u + fz * inset];
      const ends: XZ[] = [-1, 1].map((k) => [at[0] - fz * half * k, at[1] + fx * half * k]);
      return ends.every((p) => inRing(s.apron, ...p) && edgeDist([s.apron], ...p) > 0.15) ? { at, inset, fx, fz, half, color } : undefined;
    });
  });
}
