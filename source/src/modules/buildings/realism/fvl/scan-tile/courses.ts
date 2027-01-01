import type { Slope } from '../../roofwork-slope.ts';

const PIXEL = 0.0011;
export const GONE = 7, WHOLE = 14;

export function resolved(s: Slope, step: number, cx: number, cy: number, cz: number) {
  const cu = cx * s.t[0] + cz * s.t[2], cv = cx * s.b[0] + cy * s.b[1] + cz * s.b[2];
  const h = cx * s.n[0] + cy * s.n[1] + cz * s.n[2] - s.o;
  return (u: number, v: number) => {
    if (h <= 0) return 0;
    const du = u - cu, dv = v - cv, d = Math.hypot(du, dv, h);
    const along = dv / d, seen = Math.sqrt(Math.max(0, 1 - along * along));
    const px = (step * seen) / (d * PIXEL);
    const t = Math.max(0, Math.min(1, (px - GONE) / (WHOLE - GONE)));
    return t * t * (3 - 2 * t);
  };
}
