import type { RGB } from '../../atmosphere.ts';
import { smooth } from '../../weather.ts';
import { daylight } from '../grade/cine.ts';
import type { Conditions, Medium } from './medium.ts';

export const CLEAR_AIR = {
  haze: 0.3,
  low: 0.1,
  onset: 60,
  beam: 0.35,
  mist: 0.25,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function clearAir(m: Medium, c: Conditions, strength: number): Medium {
  const p = c.weather, t = Math.min(1, strength) * daylight(c.sunY, smooth(0.6, 1, p.cover), p) * (1 - Math.min(1, p.rain + p.snow));
  if (t <= 0) return m;
  const A = CLEAR_AIR, k = (v: number) => lerp(1, v, t);
  return { ...m, extinction: scale(m.extinction, k(A.haze)), low: m.low * k(A.low), onset: m.onset + A.onset * t, beam: scale(m.beam, k(A.beam)), mist: m.mist * k(A.mist) };
}
