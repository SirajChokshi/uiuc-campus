export interface Sharpening {
  gain: number;
  x: number;
  y: number;
  ease: number;
  limit: number;
  over: number;
}

export const QUIET: [number, number] = [0.006, 0.02];
export const SMOOTHED = 0.25;

export const NATIVE: Sharpening = { gain: 0.8, x: 1.5, y: 1.5, ease: 15, limit: 0.05, over: 0.03 };
export const STRETCHED: Sharpening = { gain: 1.8, x: 0, y: 1, ease: 4, limit: 0.1, over: 0.04 };
const RAMP = 0.15;

export function sharpeningAt(k: number, strength = 1): Sharpening {
  const drop = Number.isFinite(k) ? Math.max(0, 1 - k) : 0;
  const x = Math.min(1, drop / RAMP), t = x * (2 - x);
  const at = (f: keyof Sharpening) => NATIVE[f] + (STRETCHED[f] - NATIVE[f]) * t;
  return { gain: (at('gain') + 2.5 * Math.min(0.3, Math.max(0, drop - RAMP))) * strength, x: at('x'), y: at('y'), ease: at('ease'), limit: at('limit'), over: at('over') };
}

export function lift(c: number, ring: readonly number[], s: Sharpening = NATIVE, mixed = 0) {
  const lo = Math.min(c, ...ring), hi = Math.max(c, ...ring), range = hi - lo, mean = ring.reduce((a, b) => a + b, 0) / ring.length;
  const q = Math.min(1, Math.max(0, (range - QUIET[0]) / (QUIET[1] - QUIET[0])));
  const k = (s.gain * q * q * (3 - 2 * q) * Math.min(1, Math.max(0, 1 - mixed / SMOOTHED))) / (1 + range * s.ease);
  const d = (c - mean) * k, soft = d / (1 + Math.abs(d) / s.limit);
  return Math.min(hi + s.over, Math.max(lo - s.over, c + soft)) - c;
}
