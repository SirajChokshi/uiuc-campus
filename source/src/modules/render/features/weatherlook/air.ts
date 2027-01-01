import { luminance, type RGB } from '../../atmosphere.ts';
import { smooth, type WeatherParams } from '../../weather.ts';
import type { Conditions, Medium } from '../volumetric/medium.ts';

export const OVERCAST_AIR = {
  haze: 0.35,
  low: 0.6,
  bias: 0.2,
  onset: 35,
  mist: 0.4,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const dryOvercast = (p: WeatherParams) => smooth(0.2, 0.9, smooth(0.6, 1, p.cover)) * smooth(0.0032, 0.0014, p.fog);

export function weatherAir(m: Medium, c: Conditions): Medium {
  const t = dryOvercast(c.weather) * smooth(-0.06, 0.12, c.sunY);
  if (t <= 0) return m;
  const A = OVERCAST_AIR, k = (v: number) => lerp(1, v, t);
  const l = luminance(m.extinction), bias = k(A.bias), haze = k(A.haze);
  const extinction = m.extinction.map((e) => lerp(l, e, bias) * haze) as RGB;
  return { ...m, extinction, low: m.low * k(A.low), onset: m.onset + A.onset * t, mist: m.mist * k(A.mist) };
}
