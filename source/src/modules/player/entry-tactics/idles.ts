export type Gesture = 'none' | 'beckon' | 'glance' | 'roll';
export interface Idle {
  on: boolean;
  k: number;
  t: number;
  seed: number;
  gesture: Gesture;
  at: number; len: number;
  way: number;
  hand?: 0 | 1;
  next: number;
  still: number;
}

const idles = new WeakMap<object, Idle>();
export const idleOf = (who: object) => idles.get(who);
export function idleFor(who: object, seed: number): Idle {
  let i = idles.get(who);
  if (!i) idles.set(who, (i = { on: false, k: 0, t: (seed % 97) * 0.37, seed: (seed * 2654435761) >>> 0 || 1, gesture: 'none', at: 0, len: 1, way: 1, next: 0.8 + (seed % 5) * 0.5, still: 0 }));
  return i;
}
export function roll(i: Idle) { i.seed = (Math.imul(i.seed, 1664525) + 1013904223) >>> 0; return i.seed / 4294967296; }
export const LENGTH: Record<Gesture, number> = { none: 1, beckon: 1.5, glance: 1.3, roll: 1.2 };
export function shown(i: Idle) {
  if (i.gesture === 'none') return 0;
  const u = i.at / i.len, t = Math.min(1, Math.max(0, Math.min(u / 0.22, (1 - u) / 0.25)));
  return t * t * (3 - 2 * t);
}
