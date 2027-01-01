import type { Hit } from '../durable/rules.ts';

const BUMP = 5;
const HARD = 10;
const THIRD = 34, MOST = 44;
const HARDEST = 30;
const SCRAP = 5;

export function wreckCost(cost: number, h: Hit) {
  if (cost <= BUMP || h.give !== 'solid') return cost;
  if (cost >= HARD) return THIRD + (MOST - THIRD) * Math.min(1, (cost - HARD) / (HARDEST - HARD));
  const t = (cost - BUMP) / (HARD - BUMP);
  return cost + (THIRD - HARD) * t * t * (3 - 2 * t);
}

export const finishing = (due: number, health: number) => (due >= THIRD - 1 && health - due <= SCRAP ? Math.max(due, health) : due);
