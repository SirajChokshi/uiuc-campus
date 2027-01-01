import { outside, union } from '../carve.ts';
import type { Wall } from '../model.ts';

interface Stretch { w: Wall; s0: number; s1: number }

const CLEAR = 0.6;
const gablesOn = (h: Stretch) => (h.w.fit?.crests ?? []).filter((g) => g.back > 0);

export const inGable = (h: Stretch) => gablesOn(h).some((g) => h.s1 > g.s0 && h.s0 < g.s1);

export function besideGables<T extends Stretch>(open: T[], min: number): T[] {
  return open.flatMap((h) => outside(h.s0, h.s1, union(gablesOn(h).map((g): [number, number] => [g.s0 - CLEAR, g.s1 + CLEAR])))
    .filter(([s0, s1]) => s1 - s0 >= min).map(([s0, s1]) => ({ ...h, s0, s1 })));
}
