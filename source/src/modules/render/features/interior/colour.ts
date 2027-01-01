import { luminance, type RGB } from '../../atmosphere.ts';

export const grey = (c: RGB): RGB => { const l = Math.max(luminance(c), 1e-5); return [c[0] / l, c[1] / l, c[2] / l]; };

export function kelvin(k: number): RGB {
  const t = k / 100, c = (v: number) => (Math.min(255, Math.max(0, v)) / 255) ** 2.2;
  return grey([t <= 66 ? 1 : c(329.7 * (t - 60) ** -0.1332), c(t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755), t >= 66 ? 1 : c(138.52 * Math.log(t - 10) - 305.04)]);
}
export function balanced(k: number, white: number, cast: number): RGB {
  const a = kelvin(k), w = kelvin(white);
  return grey([(a[0] / w[0]) ** cast, (a[1] / w[1]) ** cast, (a[2] / w[2]) ** cast]);
}
