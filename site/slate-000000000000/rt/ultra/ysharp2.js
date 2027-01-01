// ysharp2: a firmer setting of ysharp. The fine band gains a quarter more, and a gentler second band about two
// pixels wide restores detail that the first one's single-pixel reach leaves soft. That band eases off sooner on
// strong edges and may barely pass its neighbourhood, which keeps halos away.
// `off=ysharp2` returns to ysharp's own setting; `?ysharp2=<n>` scales the second band.

/** Scale on the gain of the fine band. */
export const FIRM = 1.25;
/** The second band, in the terms of ysharp's settings. */
export const WIDE = { gain: 1.0, x: 1, y: 2, ease: 8, limit: 0.06, over: 0.015 };
/** Share of both kept on a canvas shown 1:1. */
export const WIDE_NATIVE = 0.6;

/** The change the second band adds to `v`, the result of the first. */
export function widen(c, v, ring, s = WIDE) {
  const lo = Math.min(c, ...ring), hi = Math.max(c, ...ring), range = hi - lo, mean = ring.reduce((a, b) => a + b, 0) / ring.length;
  const q = Math.min(1, Math.max(0, (range - 0.006) / 0.014));
  const d = ((c - mean) * s.gain * q * q * (3 - 2 * q)) / (1 + range * s.ease), soft = d / (1 + Math.abs(d) / s.limit);
  return Math.min(Math.max(hi, v) + (soft > 0 ? s.over : 0), Math.max(Math.min(lo, v) - (soft < 0 ? s.over : 0), v + soft));
}
