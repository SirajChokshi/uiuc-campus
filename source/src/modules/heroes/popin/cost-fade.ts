
import type { Level } from '../budget.ts';

export const FADE_WITHIN = 100;

export function dissolves(h: { d: number; levels: readonly Pick<Level, 'tier'>[] }, from: number, to: number) {
  return to >= 0 && from > to && h.levels[to]?.tier === 0 && h.d <= FADE_WITHIN;
}

export interface Swap { h: Parameters<typeof dissolves>[0]; to: number }
