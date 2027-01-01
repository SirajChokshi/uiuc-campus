import { fairMedium } from './fair.ts';
import type { Weather } from '../../api.ts';
import { luminance, type RGB } from '../../atmosphere.ts';
import { PRESETS, smooth, type WeatherParams } from '../../weather.ts';
import { weatherAir } from '../weatherlook/air.ts';

interface Air {
  gain: number;
  rayleigh: number;
  angstrom: number;
  onset: number;
  shaft: number;
  beam: number;
  veiled: number;
  shade: number;
  mist: number;
  mistHeight: number;
  glow: number;
}

const AIR: Record<Weather, Air> = {
  clear:    { gain: 1.7,  rayleigh: 0.5,  angstrom: 1.3, onset: 40, shaft: 0.006, beam: 1,    veiled: 0,   shade: 0.18, mist: 0,     mistHeight: 1.6, glow: 0.17 },
  cloudy:   { gain: 1.7,  rayleigh: 0.4,  angstrom: 1.1, onset: 35, shaft: 0.007, beam: 1.1,  veiled: 0.4, shade: 0.2,  mist: 0,     mistHeight: 1.6, glow: 0.21 },
  overcast: { gain: 1.5,  rayleigh: 0.15, angstrom: 0.8, onset: 25, shaft: 0.008, beam: 0.5,  veiled: 0.5, shade: 0.2,  mist: 0,     mistHeight: 2,   glow: 0.28 },
  rain:     { gain: 1.2,  rayleigh: 0.05, angstrom: 0.5, onset: 12, shaft: 0.012, beam: 1,    veiled: 3,   shade: 0.3,  mist: 0.005, mistHeight: 3,   glow: 0.42 },
  storm:    { gain: 1.15, rayleigh: 0.03, angstrom: 0.4, onset: 8,  shaft: 0.014, beam: 0.9,  veiled: 2.5, shade: 0.3,  mist: 0.008, mistHeight: 4,   glow: 0.49 },
  fog:      { gain: 0.7,  rayleigh: 0,    angstrom: 0,   onset: 3,  shaft: 0.02,  beam: 1.1,  veiled: 3,   shade: 0.35, mist: 0.035, mistHeight: 1.5, glow: 0.7 },
  snow:     { gain: 1.1,  rayleigh: 0.02, angstrom: 0.2, onset: 8,  shaft: 0.012, beam: 0.7,  veiled: 1.6, shade: 0.25, mist: 0.005, mistHeight: 3,   glow: 0.45 },
};
const KEYS = Object.keys(AIR.clear) as (keyof Air)[];
const NAMES = Object.keys(AIR) as Weather[];

function blend(p: WeatherParams): Air {
  const out = Object.fromEntries(KEYS.map((k) => [k, 0])) as unknown as Air;
  let sum = 0;
  for (const n of NAMES) {
    const q = PRESETS[n];
    const e = (p.cover - q.cover) ** 2 * 4 + (p.gloom - q.gloom) ** 2 * 4 + (p.sun - q.sun) ** 2 * 2 + Math.log(Math.max(p.fog, 1e-5) / q.fog) ** 2
      + (p.rain - q.rain) ** 2 * 3 + (p.snow - q.snow) ** 2 * 3 + (p.storm - q.storm) ** 2 * 2;
    const w = 1 / (e + 1e-4) ** 2;
    sum += w;
    for (const k of KEYS) out[k] += AIR[n][k] * w;
  }
  for (const k of KEYS) out[k] /= sum;
  return out;
}

const INVERSE_WAVELENGTH: RGB = [550 / 680, 1, 550 / 440];

export function spectrum(rayleigh: number, angstrom: number): RGB {
  const s = INVERSE_WAVELENGTH.map((l) => rayleigh * l ** 4 + (1 - rayleigh) * l ** angstrom) as RGB;
  const l = luminance(s);
  return [s[0] / l, s[1] / l, s[2] / l];
}

export interface Conditions {
  weather: WeatherParams;
  density: number;
  height: number;
  sunY: number;
  morning: boolean;
  direct: RGB;
  fog: RGB;
}

export interface Medium {
  extinction: RGB;
  height: number;
  low: number;
  lowHeight: number;
  onset: number;
  beam: RGB;
  risen: number;
  shaft: number;
  shaftHeight: number;
  shade: number;
  g: number;
  mist: number;
  mistHeight: number;
  glow: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const medium = (c: Conditions): Medium => weatherAir(baseMedium(c), c);

function baseMedium(c: Conditions): Medium {
  const a = blend(c.weather);
  const sigma = Math.max(c.density, 1e-6);
  const thick = smooth(0.0015, 0.012, sigma);
  const open = 1 - thick;
  const day = smooth(-0.04, 0.08, c.sunY);
  const slant = smooth(0.55, 0.15, c.sunY) * smooth(-0.12, 0.04, c.sunY);
  const humid = c.morning ? smooth(0.6, 0.15, c.sunY) * smooth(-0.2, 0.02, c.sunY) : 0;

  const shape = spectrum(a.rayleigh, a.angstrom);
  const k = sigma * a.gain * (1 + open * (0.2 * slant + 0.1 * humid));

  const presence = lerp(smooth(0.5, 0.15, c.sunY), lerp(0.7, 1, slant), smooth(0.4, 1.4, a.veiled));
  const gain = a.beam * (1 + 0.15 * humid) * 0.11, level = gain * presence * day;
  const fogL = Math.max(luminance(c.fog), 1e-4), floor = a.veiled * fogL;
  const dl = luminance(c.direct);
  const boost = dl < floor ? floor - dl : 0;
  const tint: RGB = [1.08, 1, 0.9];
  const beam: RGB = [0, 1, 2].map((i) => (c.direct[i] + boost * tint[i] * (c.fog[i] / fogL)) * level) as RGB;

  return fairMedium({
    extinction: [shape[0] * k, shape[1] * k, shape[2] * k],
    height: Math.max(c.height, 5),
    low: sigma * open * (0.5 + 0.5 * slant + 0.3 * humid),
    lowHeight: 22,
    onset: a.onset,
    beam,
    risen: presence * day,
    shaft: a.shaft,
    shaftHeight: lerp(28, 40, thick),
    shade: a.shade,
    g: lerp(0.65, 0.5, thick),
    mist: (a.mist > 1e-4 ? a.mist : 0) + open * 0.008 * humid,
    mistHeight: a.mistHeight,
    glow: a.glow,
  }, c);
}
