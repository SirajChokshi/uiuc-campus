import type { Grade, V2, V3 } from '../grade/model.ts';

export const EVENING = {
  drop: 1.5,
  adapt: 0.6,
  range: [3, 0.2] as V2,
  warm: 0.03,
  contrast: 1.95,
  lift: 0.08,
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix2 = (a: V2, b: V2, t: number): V2 => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

export function evening(sunY: number) {
  const t = Math.min(1, Math.max(0, (0.15 - sunY) / 0.25));
  return t * t * (3 - 2 * t);
}

export function atHome(g: Grade, t: number, curve: (contrast: number) => V3, E = EVENING): Grade {
  if (!(t > 0)) return g;
  const k: V2 = [E.adapt, E.adapt], warm = mix(g.warm, E.warm, t), contrast = mix(g.contrast, E.contrast, t);
  const c: V3 = [1 + warm, 1 + warm * 0.1, 1 - warm], n = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return {
    ...g, prior: g.prior - E.drop * t, adapt: mix2(g.adapt, k, t), far: mix2(g.far, k, t), range: mix2(g.range, E.range, t),
    warm, gains: [c[0] / n, c[1] / n, c[2] / n], contrast, curve: curve(contrast), lift: mix(g.lift, E.lift, t),
  };
}
