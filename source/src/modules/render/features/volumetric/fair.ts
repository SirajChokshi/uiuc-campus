
import { luminance, type RGB } from '../../atmosphere.ts';
import { smooth, type WeatherParams } from '../../weather.ts';
import type { Conditions, Medium } from './medium.ts';

export const FAIR = {
  cast: 0.16,
  from: 120,
  to: 1600,
  onset: 110,
  gain: 1.12,
};

export function fairAir(p: WeatherParams, sunY: number): number {
  const open = smooth(0.3, 0.65, p.sun) * smooth(0.0011, 0.0007, p.fog) * smooth(0.1, 0, p.rain + p.snow);
  return open * smooth(-0.02, 0.12, sunY);
}

export function fairMedium(m: Medium, c: Conditions): Medium {
  const t = fairAir(c.weather, c.sunY);
  if (t <= 0) return m;
  const l = luminance(m.extinction), k = 1 + (FAIR.gain - 1) * t;
  const extinction = m.extinction.map((e) => (e + (l - e) * t) * k) as RGB;
  return { ...m, extinction, low: m.low * k, onset: m.onset + FAIR.onset * t };
}

export const REACH = {
  lift: 0.45,
  from: 700,
  to: 4500,
};

export const reachLift = (fair: number, gain: number) => REACH.lift * fair * smooth(0.8, 1.7, gain);
