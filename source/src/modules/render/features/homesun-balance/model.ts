
import type { WeatherParams } from '../../weather.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export interface HomeDaylight {
  day: number;
  lamp: number;
  share: number;
  switched: number;
  gain: number;
  floor: number;
  ease: number;
  seen(d: number): number;
}

export const SUN = {
  keep: 0.9,
  most: 1.2,
  knee: 0.55,
  room: 1.3,
  texture: 0.55,
  albedo: 0.45,
  vivid: 0.3,
  least: 0.6,
};

export const RANGE = {
  slope: 0.9,
  unease: 0.8,
  up: 0.5,
  down: 0.7,
  pivot: 0.2,
  aim: 1.4,
  least: 0.2,
};

export const ANCHOR = {
  top: -1.4,
  lean: 1.5,
  close: 0.85,
  open: 0.3,
  most: 1.2,
  rise: 0.3,
  spare: 0.75,
  from: -4.5,
  to: -2.5,
  unlift: 0.25,
};

export function anchor(level: number, A = ANCHOR) {
  const d = A.top - level;
  return clamp(d * (d < 0 ? A.close : A.open), -A.most, A.rise);
}

export function need(dev: number, slope: number, R = RANGE) {
  return clamp((R.aim / Math.max(dev, 0.2) - 1) / Math.max(slope, 1e-3), R.least, 1.3);
}

export const SKY = {
  cloud: 0.1, gloom: 0.5, rain: 0.05, fog: 0.15, low: 0.22,
  undone: 0.72,
  range: [0.85, 0.3] as [number, number],
};

export const daytime = (y: number) => smooth(-0.02, 0.14, y);

export const sunny = (y: number, p: WeatherParams) => daytime(y) * smooth(0.15, 0.4, p.sun);

export function dimming(y: number, p: WeatherParams, K = SKY) {
  const cloud = smooth(0.5, 1, p.cover), low = smooth(0.6, 0.15, y);
  const grey = K.cloud * cloud + K.gloom * p.gloom + K.rain * p.rain + K.fog * smooth(0.004, 0.022, p.fog);
  return grey + K.low * low * (1 - 0.6 * cloud);
}

function light(r: HomeDaylight, d: number, on: boolean) {
  const k = clamp(d, 0, 1), share = 1 + (r.share - 1) * k;
  return r.day * d + r.lamp * (0.85 + 0.3 * (1 - k)) * share * (on ? 1 : 1 - r.switched) + r.floor;
}

export function daylit(r: HomeDaylight) {
  const all = light(r, 1, true);
  return smooth(0.15, 0.6, r.day / Math.max(all, 1e-3));
}

export function surviving(r: HomeDaylight, d: number, on: boolean, K = SKY) {
  const scene = Math.log2(Math.max(light(r, 1, on), 1e-3) / Math.max(light(r, r.gain, on), 1e-3));
  const own = Math.log2(Math.max(r.seen(d), 1e-3) / Math.max(r.seen(1), 1e-3));
  return (scene - own) * (1 - K.undone);
}

export function skyBias(r: HomeDaylight, y: number, p: WeatherParams, d: number, on: boolean, K = SKY) {
  const w = daytime(y) * daylit(r);
  if (w <= 0) return 0;
  const want = dimming(y, p, K), has = surviving(r, d, on, K);
  const b = clamp(has - want, -K.range[0], Math.min(K.range[1], want));
  return b * w;
}

export function spread(r: HomeDaylight, y: number, dim = 0, R = RANGE) {
  return (R.slope + R.unease * 0.35 * clamp(r.ease, 0, 1)) * daytime(y) * daylit(r) * (1 - 0.75 * clamp(dim / 0.7, 0, 1));
}

export function widened(d: number, slope: number, R = RANGE) {
  const lim = d > 0 ? R.up : R.down;
  return lim * Math.tanh((d * slope) / lim);
}

export function held(m: number, S = SUN) {
  if (m <= S.knee) return m;
  const x = Math.log2(m / S.knee);
  return S.knee * 2 ** (x / (1 + x / S.room));
}

export const anchoring = (r: HomeDaylight, y: number, dim = 0) => daytime(y) * daylit(r) * (1 - 0.6 * clamp(dim / 0.7, 0, 1));

export const SHAPED = {
  allow: 0.05,
  yield: 1.8,
  floor: 0.4,
  calm: 0.25,
  follow: 1,
  heat: 0.8,
  cool: 1,
  lift: 0.5,
  liftMost: 0.3,
};

export const beyond = (d: number, S = SHAPED) => Math.sign(d) * Math.max(0, Math.abs(d) - S.calm) || 0;

export const yielded = (scale: number, dev: number, S = SHAPED) => Math.min(scale, Math.max(S.floor, scale - S.yield * Math.max(0, dev - S.allow)));
