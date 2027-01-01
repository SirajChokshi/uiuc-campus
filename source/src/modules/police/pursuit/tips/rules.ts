import type { XZ } from '../../../../core/data.ts';
import { clamp } from '../../nav.ts';

export type Cause = 'speed' | 'drift' | 'offroad' | 'wrongway' | 'crash' | 'sprint' | 'ride';

export const TIPS = {
  from: 3,
  beat: 0.25,
  speed: 21,
  over: 1.5,
  wild: 10,
  drift: 0.5,
  kerb: 4,
  crash: 10,
  sprint: 0.78,
  ride: 10,
  notice: 0.75,
  echo: 1.5,
  reach: { car: 40, crash: 50, foot: 20 } as Record<'car' | 'crash' | 'foot', number>,
  follow: 1.5,
  hidden: 0.5,
  delay: [2.4, 3] as [number, number],
  patience: 0.6,
  grace: 0.5,
  spare: 0.6,
  gap: 22,
  retry: 8,
  most: [0, 0, 1, 2, 3, 3],
  news: { car: 45, foot: 20 },
  error: { car: 14, foot: 6 },
  turn: 0.3,
  setback: 0.25,
  lead: 2,
  rush: 10,
  far: { car: 200, foot: 80 },
  clear: { car: 140, foot: 65 },
  tired: 0.6,
  rank: 1,
  marked: 12,
};

export interface Driving { speed: number; limit: number; drift: number; off: number; wrong: boolean }

export function reckless(d: Driving): Cause | null {
  if (d.speed > Math.max(TIPS.speed, d.limit * TIPS.over)) return 'speed';
  if (d.speed < TIPS.wild) return null;
  if (d.drift > TIPS.drift) return 'drift';
  if (d.off > TIPS.kerb) return 'offroad';
  if (d.wrong) return 'wrongway';
  return null;
}

export function reachOf(cause: Cause, hidden: number, night = 0) {
  if (hidden >= TIPS.hidden) return 0;
  const r = cause === 'crash' ? TIPS.reach.crash : cause === 'sprint' || cause === 'ride' ? TIPS.reach.foot : TIPS.reach.car;
  return r * (1 - clamp(hidden, 0, 1)) * (1 - 0.3 * night);
}

export function garbled(at: XZ, vel: XZ, car: boolean, rng: () => number): { at: XZ; vel: XZ } {
  const e = car ? TIPS.error.car : TIPS.error.foot, a = rng() * Math.PI * 2, r = e * (0.4 + 0.6 * rng());
  const t = (rng() < 0.5 ? -1 : 1) * TIPS.turn * (0.3 + 0.7 * rng()), k = 0.8 + 0.3 * rng(), c = Math.cos(t), s = Math.sin(t);
  return { at: [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r], vel: [(vel[0] * c - vel[1] * s) * k, (vel[0] * s + vel[1] * c) * k] };
}
