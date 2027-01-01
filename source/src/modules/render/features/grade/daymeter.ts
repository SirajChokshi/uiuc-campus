import { smooth } from '../../weather.ts';
import type { Conditions } from './model.ts';
import { METER } from './tuning.ts';

export const DAYMETER = 1;

export function dayMeterStrength(quality: string, fx: string | null): number {
  const spec = (fx ?? '').split(',').map((s) => s.replace(/^ /, '+'));
  if (spec[0]?.startsWith('only:')) return [spec[0].slice(5), ...spec.slice(1)].includes('daymeter') ? DAYMETER : 0;
  if (spec.includes('-daymeter') || spec.includes('none')) return 0;
  return spec.includes('+daymeter') || quality === 'high' || quality === 'ultra' ? DAYMETER : 0;
}

export function dayMeterShare(s: Conditions, strength: number) {
  const p = s.weather, t = Math.min(1, Math.max(0, +s.indoors));
  return strength * smooth(0.12, 0.32, s.sunY) * smooth(0.5, 0.9, p.sun) * (1 - smooth(0, 0.6, s.deck)) * (1 - smooth(0.002, 0.008, p.fog)) * (1 - s.snow) * (1 - t);
}

export const DAY_PATH: [number, number][] = [[0.3, -0.08], [0.5, -0.17], [0.7, -0.21]];

export function dayShift(sunY: number) {
  const P = DAY_PATH;
  if (sunY <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) if (sunY <= P[i][0]) return P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * (sunY - P[i - 1][0])) / (P[i][0] - P[i - 1][0]);
  return P[P.length - 1][1];
}

export const DAY = {
  skyFrom: 2500,
  sky: 0.6,
  skyHigh: 0.4,
  edge: 0.3,
  spread: 0.14,
  centreY: 0.56,
  trim: [1.3, 1.5] as [number, number],
  lean: 0.25,
  highLean: 1.5,
  highReach: 4,
  adapt: [0.55, 0.68] as [number, number],
  deep: 0.3,
  deepFrom: 0.7,
  range: [1.5, 2.5] as [number, number],
  ceiling: 2.15,
  knee: 0.6,
  guard: 0.8,
  keep: 0.62,
  toDark: 0.9,
  toLight: 1.8,
  steady: 0.18,
  fastest: 1.6,
};

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function dayCorrection(short: number, high: number) {
  const x = Math.max(short - DAY.deepFrom, 0), room = DAY.ceiling - high;
  const c = short * DAY.adapt[short < 0 ? 0 : 1] + ((x * x) / (x + DAY.knee)) * DAY.deep;
  const h = Math.max(DAY.knee - Math.abs(c - room), 0) / DAY.knee, held = Math.min(c, room) - h * h * DAY.knee * 0.25;
  const g = mix(c, Math.max(held, Math.min(c, Math.max(short, 0) * DAY.keep)), DAY.guard), R = DAY.range[g < 0 ? 0 : 1];
  return g / (1 + (Math.abs(g) / R) ** 6) ** (1 / 6);
}

export interface DayTile { u: number; v: number; level: number; sky: number }

export function dayLevels(tiles: DayTile[]) {
  const w = tiles.map((t) => {
    const x = t.u - 0.5, y = t.v - DAY.centreY;
    return mix(DAY.edge, 1, Math.exp(-(x * x + y * y) / DAY.spread)) * mix(1, DAY.sky, t.sky);
  });
  let s = 0, s2 = 0, n = 0;
  tiles.forEach((t, i) => { s += t.level * w[i]; s2 += t.level * t.level * w[i]; n += w[i]; });
  const mean = s / n, dev = clamp(Math.sqrt(Math.max(s2 / n - mean * mean, 0)), ...METER.deviation);
  let a = 0, b = 0, ha = 0, hb = 0;
  tiles.forEach((t, i) => {
    const d = t.level - mean, c = clamp(d, -dev * DAY.trim[0], dev * DAY.trim[1]), stray = Math.abs(d - c) / dev;
    const k = (w[i] * 2 ** (clamp(c, -2.5, 2.5) * DAY.lean)) / (stray * stray * 2 + 1);
    const e = clamp(d, -DAY.highReach, DAY.highReach), q = mix(1, DAY.skyHigh, t.sky) * 2 ** (e * DAY.highLean);
    a += c * k; b += k; ha += e * q; hb += q;
  });
  return { level: mean + a / b, high: mean + ha / hb };
}

export function dayGoal(tiles: DayTile[], prior: number, sunY: number) {
  const { level, high } = dayLevels(tiles);
  return dayCorrection(prior + dayShift(sunY) - level, high - prior);
}
