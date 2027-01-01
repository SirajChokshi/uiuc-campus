
import { RISER } from './walkin-dh.ts';

export const SMALL = RISER + 1e-6;
const SHORT = 1 / 5, SHORT_FLAT = 0.3;
export const TALL = 0.6;

export const railed = (h: number) => Math.abs(h) >= TALL - 1e-6;

export function shortSlope(h: number, avail: number, front: number, landing?: number): { flat: number; run: number } | null {
  if (h > SMALL) return null;
  const flat = landing !== undefined && Number.isFinite(landing) ? Math.max(0.05, landing) : Math.max(SHORT_FLAT, front <= 0.6 ? front : 0);
  const run = h / SHORT;
  return flat + run <= avail + 1e-6 ? { flat, run } : null;
}

export const STRETCH = 1.1, SQUEEZE = 0.8, LEAST = 1.95;

export function loweredTop(top: number, tall: number, floor: number, head?: number): number {
  const want = head !== undefined && Number.isFinite(head) ? head : floor + tall;
  const y = Math.min(top, Math.max(floor + LEAST, want));
  return floor + Math.max(Math.min(tall, Math.max(LEAST, SQUEEZE * tall)), Math.min(Math.max(STRETCH * tall, LEAST), y - floor));
}
