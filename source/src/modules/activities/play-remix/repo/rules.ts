import { kit } from '../../plan.ts';

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const payFor = (metres: number, work = 0, rate = 1) => kit.wage(Math.min(metres, 2200) / 14 + 25 + work * 0.6, rate);

export const hardness = (done: number) => clamp(done / 8);

export const conditionOf = (lost: number, dents = 2) => Math.max(0, Math.round(100 - dents * Math.max(0, lost)));
export const TOO_DENTED = 40;

export const felt = (severity: number) => (severity > 0 ? 6 + (severity * 40) / 1.1 : 0);

export const careScore = (left: number) => clamp(0.5 + (left - 70) / 45);

export const total = (own: number | undefined, left: number) => (own === undefined ? careScore(left) : clamp(own * 0.75 + careScore(left) * 0.25));

export function bonusFor(reward: number, own: number | undefined, left: number) {
  const care = left >= 95 ? reward * 0.4 : (reward * 0.3 * Math.max(0, left - 50)) / 45;
  if (own === undefined) return Math.round(left >= 95 ? kit.five(care) : care);
  return Math.round(care * 0.5 + reward * 0.35 * clamp((own - 0.4) / 0.5));
}

export const paceScore = (t: number, par: number, floor = 0.3) => mix(1, floor, clamp((t - par) / par));

export const mmss = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.floor(Math.max(0, t) % 60)).padStart(2, '0')}`;
