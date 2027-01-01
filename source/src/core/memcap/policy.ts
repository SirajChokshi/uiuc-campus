

import type { Pool } from './budget.ts';

export interface Policy {
  every: number;
  rise: Record<Pool, number>;
  fall: Record<Pool, number>;
  low: number;
  onset: number;
  hold: number;
  holdMax: number;
  ease: number;
  gap: number;
  rate: number;
  slice: number;
  coverSlice: number;
  hardSlice: number;
  hardGap: number;
  confirm: Record<Pool, number>;
  surge: number;
  chunk: number;
  grace: number;
  credit: Record<Pool, number>;
  inflight: number;
  expire: number;
  now: () => number;
}

export const LIVE: Policy = {
  every: 1,
  rise: { cpu: 5, gpu: 2 },
  fall: { cpu: 1, gpu: 0.5 },
  low: 0.95,
  onset: 0.96,
  hold: 10,
  holdMax: 80,
  ease: 0.05,
  gap: 2,
  rate: 0.03,
  slice: 1,
  coverSlice: 8,
  hardSlice: 40,
  hardGap: 1,
  confirm: { cpu: 4, gpu: 1.5 },
  surge: 0.12,
  chunk: 0.01,
  grace: 20,
  credit: { cpu: 30, gpu: 3 },
  inflight: 0.15,
  expire: 90,
  now: () => performance.now(),
};

export function pressureAt(used: number, soft: number, hard: number, onset: number) {
  const from = soft * onset;
  if (used <= from) return 0;
  if (used >= hard) return 1;
  return used < soft ? (0.5 * (used - from)) / (soft - from) : 0.5 + (0.5 * (used - soft)) / Math.max(1e-9, hard - soft);
}
