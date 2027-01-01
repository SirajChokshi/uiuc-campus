import { smooth } from './weather.ts';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const LIT_EXPOSURE = 0.86, LIT_LIFT = 0.2;

export function duskGlare(glare: number, night: number, dark: number) {
  return dark < 1 ? Math.min(Math.max(glare, 0), smooth(0.25, 0.7, night)) : 0;
}

export function settleDusk(exposure: number, lift: number, dayExposure: number, night: number, dark: number, k: number) {
  if (k <= 0) return { exposure, lift };
  const quietE = lerp(dayExposure, lerp(1.2, 1.12, dark), night), quietL = lerp(0.2, lerp(0.6, 0.5, dark), night);
  return { exposure: Math.min(exposure, lerp(quietE, LIT_EXPOSURE, k)), lift: Math.min(lift, lerp(quietL, LIT_LIFT, k)) };
}

export function duskFill(glare: number, dark: number, k: number) {
  const had = 1 - 0.25 * glare * dark;
  return Math.min(1, (1 - 0.25 * k) / had);
}
