import type { WeatherParams } from '../../weather.ts';
import type { Place } from '../herolight/place.ts';
import { atHome } from '../roomshome/evening.ts';
import { AUTHORED, meterPlace } from './authored.ts';
import { CINE, daylight, withCine } from './cine.ts';
import { withMood, type RoomMood } from './mood.ts';
import { ADAPT, CURVE, INDOORS, INDOORS_AFTER_DARK, LOOKS, MOONLESS, OVERCAST, PHASE, ROOMS, SKY_PATH, WEATHER, type Look, type Metering } from './tuning.ts';

export type V3 = [number, number, number];
export type V2 = [number, number];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mix2 = (a: V2, b: V2, t: number): V2 => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

function along(col: 1 | 2) {
  const P = SKY_PATH, n = P.length, dx = (i: number) => P[i + 1][0] - P[i][0], sl = (i: number) => (P[i + 1][col] - P[i][col]) / dx(i);
  const tan = P.map((_, i) => (i === 0 || i === n - 1 || sl(i - 1) * sl(i) <= 0 ? 0 : 2 / (1 / sl(i - 1) + 1 / sl(i))));
  return (x: number) => {
    if (x <= P[0][0]) return P[0][col];
    if (x >= P[n - 1][0]) return P[n - 1][col];
    let i = 0;
    while (x > P[i + 1][0]) i++;
    const d = dx(i), t = (x - P[i][0]) / d, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * P[i][col] + (t3 - 2 * t2 + t) * d * tan[i] + (3 * t2 - 2 * t3) * P[i + 1][col] + (t3 - t2) * d * tan[i + 1];
  };
}
const skyPrior = along(1), skyExposure = along(2);

function blend<L extends Look>(a: L, b: L, t: number): L {
  const o = {} as Record<string, number | number[]>;
  for (const k of Object.keys(a) as (keyof L & string)[]) {
    const x = a[k] as number | number[], y = b[k] as number | number[];
    o[k] = typeof x === 'number' ? mix(x, y as number, t) : x.map((v, i) => mix(v, (y as number[])[i], t));
  }
  return o as unknown as L;
}

export interface Conditions {
  weather: WeatherParams;
  deck: number;
  sunY: number;
  moonY: number;
  snow: number;
  modelled?: boolean;
  indoors: boolean | number;
  home?: number;
  authored?: Place | null;
  mood?: RoomMood | null;
  cine?: number;
}

export interface Grade extends Look {
  prior: number;
  base: number;
  gains: V3;
  scotopic: number;
  curve: V3;
  preview: number;
  cine: number;
}

export const GREY = Math.log2(CURVE.grey);

export function curveFor(contrast: number): V3 {
  const a = clamp(contrast, 1.1, 2.2), d = CURVE.shoulder, m = CURVE.grey, o = CURVE.greyOut, w = m * CURVE.white;
  const p1 = m ** a, p2 = w ** a, q1 = m ** (a * d), q2 = w ** (a * d), den = (q2 - q1) * o;
  return [a, (p2 * o - p1) / den, (q2 * p1 - p2 * q1 * o) / den];
}
export const toneCurve = ([a, b, c]: V3, x: number) => Math.min(1, x ** a / (b * x ** (a * CURVE.shoulder) + c));

export function correction(g: Grade, d: number) {
  const i = d < 0 ? 0 : 1, far = Math.max(Math.abs(d) - ADAPT.calm, 0), extra = (far * far) / (far + ADAPT.calm);
  return clamp(g.adapt[i] * d + Math.max(g.far[i] - g.adapt[i], 0) * Math.sign(d) * extra, -g.range[0], g.range[1]);
}
const bound = (ev: number) => clamp(ev, ADAPT.limits[0], ADAPT.limits[1]);

export const exposureFor = (g: Grade, x: number) => bound(g.base + correction(g, g.prior - x));

function finish(g: Look, [prior, exposure]: Metering, scotopic: number): Grade {
  const c: V3 = [1 + g.warm, 1 + g.warm * 0.1, 1 - g.warm], n = lum(c);
  return { ...g, prior, base: bound(exposure), gains: [c[0] / n, c[1] / n, c[2] / n], scotopic, curve: curveFor(g.contrast), preview: 0, cine: 0 };
}

function outdoors(s: Conditions): Grade {
  const p = s.weather, y = s.sunY, dusk = smooth(...PHASE.dusk, y), dim = smooth(...PHASE.night, y);
  let g = blend(blend<Look>(LOOKS.day, LOOKS.golden, smooth(...PHASE.golden, y) * p.sun), LOOKS.overcast, s.deck);
  g = blend(blend(g, LOOKS.dusk, dusk), LOOKS.night, dim);
  const m = mix2([skyPrior(y), skyExposure(y)], OVERCAST, s.deck * (1 - dusk));
  const dark = dim * (1 - smooth(-0.02, 0.2, s.moonY) * smooth(-0.08, -0.25, y));
  m[0] += MOONLESS[0] * dark; m[1] += MOONLESS[1] * dark;

  const open = 1 - 0.5 * dim;
  const w = { gloom: smooth(0.35, 1, p.gloom) * s.deck, rain: p.rain, fog: smooth(0.004, 0.02, p.fog), snow: s.snow };
  for (const k of Object.keys(w) as (keyof typeof w)[]) {
    const { prior = 0, exposure = 0, ...o } = WEATHER[k], f = w[k] * open;
    m[0] += prior * f; m[1] += exposure * f;
    for (const q of Object.keys(o) as ('sat' | 'warm' | 'contrast')[]) g[q] += o[q]! * f;
  }
  const cine = s.cine ? Math.min(1, Math.max(0, s.cine)) * daylight(y, s.deck, p) : 0;
  withCine(g, cine); m[1] += CINE.exposure * cine;
  return { ...finish(g, m, dim), cine };
}

function authored(p: Place): Grade {
  const m = meterPlace(p), pair = (v: number): V2 => [v, v];
  const look: Look = { adapt: pair(m.adapt), far: pair(m.far), range: pair(m.range), contrast: AUTHORED.contrast, lift: 0, liftFrom: -3.8, sat: 1, warm: 0, shadow: [0, 0], high: [0, 0], vignette: 0 };
  return { ...finish(look, [m.prior, m.base], 0), preview: 1 };
}

const indoors = ({ sunY, authored: place, mood, home = 0 }: Conditions) => place ? authored(place) : withMood(atHome(finish({ ...LOOKS.indoor, warm: LOOKS.indoor.warm + INDOORS_AFTER_DARK * smooth(0.15, -0.1, sunY) }, INDOORS, 0), home, curveFor), mood);
const rooms = ({ sunY, mood }: Conditions) => withMood(finish({ ...LOOKS.rooms, warm: LOOKS.rooms.warm + INDOORS_AFTER_DARK * smooth(0.15, -0.1, sunY) }, ROOMS, 0), mood);

export function solveGrade(s: Conditions): Grade {
  const t = clamp(+s.indoors, 0, 1);
  if (t <= 0) return outdoors(s);
  const inside = s.modelled && !s.authored ? rooms : indoors;
  if (t >= 1) return inside(s);
  const g = blend(outdoors(s), inside(s), t);
  return { ...g, curve: curveFor(g.contrast) };
}
