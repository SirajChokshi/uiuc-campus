import { luminance, type RGB } from '../../atmosphere.ts';
import { smooth, type WeatherParams } from '../../weather.ts';

export const DAYOVERCAST_STRENGTH = 1;

export const OVERCAST = {
  top: 2.95, side: 3.05, under: 1.3, ground: 2.15,
  lean: 0.2,
  open: 0.5,
  foot: 0.2,
  calm: 0.9,
  sheen: 0.85, gloss: 1.35,
  crown: 3.6, turf: 1.65,
  pale: 0.5,
  people: 0.88,
  sun: 0.8,
  occlusion: 1.3,
};

export const CLOUDY: typeof OVERCAST = {
  top: 1.2, side: 1.4, under: 1.3, ground: 1.15,
  lean: 0, open: 0, foot: 0,
  calm: 0.35,
  sheen: 1, gloss: 1.1,
  crown: 1.3, turf: 1.15,
  pale: 0,
  people: 1,
  sun: 0.8,
  occlusion: 1.05,
};

export const TONE: RGB = [0.99, 1, 1.02];
export const TURN = 0.6;
export const FOOT_HEIGHT = 6;
export const PALE: [number, number] = [0.22, 0.5];
export const MOVER = 0.6;

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface Cover {
  overcast: number;
  cloudy: number;
}

export const wet = (p: WeatherParams) => smooth(0.0014, 0.0032, p.fog) * smooth(0.4, 0.62, p.gloom);
const OVERLAP = 0.6;

export function dryness(p: WeatherParams) {
  const w = wet(p);
  return ((1 - w) / (1 + OVERLAP * w)) * smooth(0.012, 0.0055, p.fog) * (1 - smooth(0, 0.6, p.snow));
}

export function cover(sunY: number, p: WeatherParams): Cover {
  if (sunY <= 0 || p.cover <= 0.42) return { overcast: 0, cloudy: 0 };
  const on = smooth(0, 0.2, sunY) * dryness(p);
  if (on <= 0) return { overcast: 0, cloudy: 0 };
  const overcast = smooth(0.7, 0.95, p.cover);
  return { overcast: overcast * on, cloudy: smooth(0.42, 0.68, p.cover) * (1 - overcast) * on };
}

export const blend = (plain: number, cloudy: number, overcast: number, c: Cover) => plain + (cloudy - plain) * c.cloudy + (overcast - plain) * c.overcast;

export const unit = (c: ArrayLike<number>): RGB => {
  const l = luminance(c);
  return l > 1e-6 ? [c[0] / l, c[1] / l, c[2] / l] : [1, 1, 1];
};
