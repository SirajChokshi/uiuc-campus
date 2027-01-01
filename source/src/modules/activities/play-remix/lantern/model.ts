import { clamp, FLAME, paceScore } from '../../packs/explore/rules.ts';
import type { Deed, Night } from './nights.ts';

export const PACE = 4.3;
export const LEG = 0.46;
export const DARK = 2.3;
export const FLOOR = 0.12;

export const PRICE: Record<Exclude<Deed, 'fork'>, { cost: number; worth: number }> = {
  share: { cost: 0.24, worth: 1 },
  guide: { cost: 0.18, worth: 1.5 },
  vigil: { cost: 0.28, worth: 1.5 },
};
export const ENOUGH = 0.6;

export const burnFor = (len: number, n: Night) => (LEG * n.burn) / Math.max(30, (len / PACE) * 1.15 + 6);
export const costOf = (d: Exclude<Deed, 'fork'>, n: Night) => PRICE[d].cost * n.cost;
export const affordable = (flame: number, cost: number) => flame - cost >= FLOOR;
export const spare = (flame: number, cost: number, burn: number, left: number) => affordable(flame, cost + (burn * left) / PACE * 0.8);
export const darkRate = (n: Night) => 1 + (DARK - 1) * n.dark;

export function rate(o: { burn: number; speed: number; gust: boolean; rush: boolean; dark: number; lead: number }) {
  let r = -o.burn * o.dark - o.lead;
  if (o.rush) r -= FLAME.rush * 0.6;
  if (o.gust && o.speed > 1) r -= FLAME.gust * 0.5;
  return r;
}

export const refilled = (flame: number, n: Night) => clamp(flame + n.refill);
export const wanted = (offered: number) => Math.max(1, Math.round(offered * ENOUGH * 2) / 2);

export interface Tally { kept: number; good: number; want: number; secs: number; par: number }

export function weights(n: Night) {
  const pace = 0.2 * n.haste, rest = 0.9 - pace;
  return { base: 0.1, flame: rest * 0.5, good: rest * 0.5, pace };
}
export const flamePart = (kept: number) => clamp((kept - 0.1) / 0.28);
export const goodPart = (good: number, want: number) => clamp(good / Math.max(0.5, want));
export const pacePart = (secs: number, par: number) => paceScore(secs, par, par * 1.8);

export function score(t: Tally, n: Night) {
  const w = weights(n);
  return clamp(w.base + w.flame * flamePart(t.kept) + w.good * goodPart(t.good, t.want) + w.pace * pacePart(t.secs, t.par));
}

export const forecast = (flame: number, burn: number, left: number, dark = 1) => flame - burn * dark * (left / PACE) * 1.15;

export function worthIt(t: { flame: number; cost: number; burn: number; left: number; good: number; want: number;   later?: number }) {
  if (t.good >= t.want || !affordable(t.flame, t.cost)) return false;
  const must = t.later !== undefined && t.good + t.later < t.want;
  return forecast(t.flame - t.cost, t.burn, t.left) > (must ? 0.04 : 0.2);
}
export function cutsThrough(t: { flame: number; burn: number; short: number; n: Night; behind: boolean;   owing?: number }) {
  const after = forecast(t.flame, t.burn, t.short, darkRate(t.n)), spareAfter = refilled(after, t.n) - (t.owing ?? 0);
  return after > (t.behind || t.n.haste > 1 ? 0.25 : 0.42) && spareAfter > 0.55;
}
