import type { Steps } from '../hero-pace.ts';

export const AHEAD = 2.5, NEARING = 4;

export function advance(steps: Steps<unknown>, ms: number, clock: () => number = () => performance.now()) {
  const end = clock() + ms;
  do { if (steps.next().done) return true; } while (clock() < end);
  return false;
}

export function lending<T>(o: object, k: string, v: unknown, f: () => T): T {
  const own = Object.getOwnPropertyDescriptor(o, k);
  Object.defineProperty(o, k, { value: v, configurable: true, writable: true, enumerable: own?.enumerable ?? false });
  try { return f(); } finally { if (own) Object.defineProperty(o, k, own); else delete (o as Record<string, unknown>)[k]; }
}
