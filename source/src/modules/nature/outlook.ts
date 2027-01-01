
import { outlook } from '../../core/outlook.ts';

export const TREES = { mid: 70, tris: 100e3 };
export const SHRUBS = 0.35;

const cache = new WeakMap<object, unknown>();
function less<T extends object>(full: T, make: (q: T) => T): T {
  if (!outlook.thin) return full;
  let v = cache.get(full) as T | undefined;
  if (!v) cache.set(full, (v = make(full)));
  return v;
}

export const plantingInside = <T extends { near: number; mid: number; far: number; shadow: number; budget: [number, number, number, number] }>(Q: T): T =>
  less(Q, (q) => {
    const far = Math.min(q.far, 60), [a, b, c, s] = q.budget;
    return { ...q, near: Math.min(q.near, 6), mid: Math.min(q.mid, 20), far, shadow: Math.min(q.shadow, far * 0.6), budget: [Math.min(a, 5e3), Math.min(b, 15e3), Math.min(c, 25e3), Math.min(s, 5e3)] };
  });
