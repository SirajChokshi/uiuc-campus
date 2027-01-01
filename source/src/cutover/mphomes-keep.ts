


export const FAR = 230;
export const NEAR = 80;
export const LONG = 40, SHORT = 12, GONE = 3;

export interface Kept {
  tend(): void;
}
export interface KeepStats { freed: number; freedMB: number; worstMs: number }

export const homeKeep: { keeper?: Kept; stats: KeepStats; scale: number } = { stats: { freed: 0, freedMB: 0, worstMs: 0 }, scale: 1 };

export function patience(d: number, reach: number, scale = 1): number {
  const k = scale * scale, far = reach + (FAR - reach) * scale, near = reach + NEAR * scale;
  if (d >= far) return GONE * k;
  if (d < near || scale >= 1) return Infinity;
  return (LONG + ((SHORT - LONG) * (d - near)) / (far - near)) * k;
}

export const mayFetch = (d: number, scale = 1) => scale > 0.65 || d < 80 + 120 * (scale - 0.5) * 2;
