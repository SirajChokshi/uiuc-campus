import { luminance, type RGB } from '../../atmosphere.ts';
import { smooth } from '../../weather.ts';

export const DAYBOUNCE_STRENGTH = 1;

export const LOOK = {
  ratio: 6.5,
  lit: 0.55, level: 0.95,
  sunWarm: 0.02,
  walls: 1.5,
  calm: 0.5,
  lean: 0.7,
  turn: 1.15,
  leanTint: [0.05, 0, -0.06] as RGB,
  open: 0.5,
  bounce: 8, floors: 1.5,
  contrast: 1.4, pivot: 0.04,
  warm: [1.06, 1, 0.92] as RGB,
  cap: 2.2,
  dark: 0.35,
  occlusion: 1.4,
  foot: 0.3, footHeight: 5,
  ground: 1.05, between: 0.4,
  groundCalm: 0.3,
  leaf: 0.35, mover: 0.3,
  moverBounce: 1.6, moverFill: 0.88,
};

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const tint = (c: ArrayLike<number>, w: number): RGB => {
  const l = luminance(c as RGB);
  return l > 1e-6 ? [mix(1, c[0] / l, w), mix(1, c[1] / l, w), mix(1, c[2] / l, w)] : [1, 1, 1];
};

export function weight(sunY: number, sun: number, deck: number, fog: number) {
  return smooth(0.03, 0.22, sunY) * smooth(0.3, 0.75, sun) * (1 - deck) * (1 - smooth(0.002, 0.008, fog));
}

export function balance(direct: number, fill: number, sunY: number, w: number): [number, number] {
  if (w <= 0 || direct <= 0 || fill <= 0) return [1, 1];
  const r = (LOOK.ratio / (direct / (Math.PI * fill))) ** w;
  const d = (direct / Math.PI) * Math.max(0.45, sunY) * LOOK.lit;
  const f = ((d + fill) * mix(1, LOOK.level, w)) / (d * r + fill);
  return [f * r, f];
}

export const outdoors = (s: { indoors: boolean; adapted?: number }) => 1 - (s.adapted ?? (s.indoors ? 1 : 0));

const WARM: RGB = [1 + LOOK.sunWarm, 1, 1 - LOOK.sunWarm * 1.5];
export const sunTint = (w: number) => tint(WARM, w);

export interface Gains { sun: RGB; fill: number }
export function regains(direct: number, fill: number, sunY: number, now: number, then: number): Gains {
  const [a, b] = balance(direct, fill, sunY, now), [c, d] = balance(direct, fill, sunY, then), t = sunTint(now), u = sunTint(then);
  return { sun: [(u[0] / t[0]) * (c / a), (u[1] / t[1]) * (c / a), (u[2] / t[2]) * (c / a)], fill: d / b };
}

export interface DoorLight { easing: boolean; out: Gains | null; in: Gains | null }
export function doorLight(direct: number, fill: number, sunY: number, w: number, full: number, indoors: boolean): DoorLight | null {
  if (full <= 0) return null;
  return {
    easing: w !== (indoors ? 0 : full),
    out: w !== full ? regains(direct, fill, sunY, w, full) : null,
    in: w > 0 ? regains(direct, fill, sunY, w, 0) : null,
  };
}
