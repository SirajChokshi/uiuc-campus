


export const FIRM = 1.25;
export const WIDE = { gain: 1.0, x: 1, y: 2, ease: 8, limit: 0.06, over: 0.015 };
export const WIDE_NATIVE = 0.6;

export function widen(c, v, ring, s = WIDE) {
  const lo = Math.min(c, ...ring), hi = Math.max(c, ...ring), range = hi - lo, mean = ring.reduce((a, b) => a + b, 0) / ring.length;
  const q = Math.min(1, Math.max(0, (range - 0.006) / 0.014));
  const d = ((c - mean) * s.gain * q * q * (3 - 2 * q)) / (1 + range * s.ease), soft = d / (1 + Math.abs(d) / s.limit);
  return Math.min(Math.max(hi, v) + (soft > 0 ? s.over : 0), Math.max(Math.min(lo, v) - (soft < 0 ? s.over : 0), v + soft));
}
