import { inPoly } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { offStair } from '../hero-stairs.ts';
import { stairGap, type WalkStair } from './walkstair-spec.ts';

type P = { x: number; y: number; z: number };
export const PAIR = 6;
const AHEAD = 45;
const ON = 4;

export const paired = (a: WalkStair, b: WalkStair) => a.hop.at.level === b.hop.at.level && a.hop.to.level !== b.hop.to.level
  && (Math.hypot(a.hop.at.at[0] - b.hop.at.at[0], a.hop.at.at[1] - b.hop.at.at[1]) < PAIR || inPoly([a.well], ...b.hop.at.at) || inPoly([b.well], ...a.hop.at.at));

export function pairOf(w: WalkStair, list: readonly WalkStair[]) {
  const gap = (o: WalkStair) => Math.hypot(o.hop.at.at[0] - w.hop.at.at[0], o.hop.at.at[1] - w.hop.at.at[1]);
  return list.filter((o) => paired(w, o)).sort((a, b) => gap(a) - gap(b))[0];
}

export function approach(spec: HeroSpec, w: WalkStair, p: P) {
  let best = stairGap(w, p);
  const foot = w.hop.at;
  for (const k of spec.stairs) for (const [from, to] of [[k.at, k.to], [k.to, k.at]]) {
    if (to.level !== foot.level || from.level === foot.level) continue;
    const on = Math.hypot(to.at[0] - foot.at[0], to.at[1] - foot.at[1]);
    if (on > 12) continue;
    const lo = Math.min(from.y, to.y), hi = Math.max(from.y, to.y);
    if (p.y < lo - 1 || p.y > hi + 1) continue;
    const off = offStair(spec, k, p.x, p.z), start = Math.hypot(p.x - from.at[0], p.z - from.at[1]);
    if (off > AHEAD && start > AHEAD) continue;
    const left = Math.abs(to.y - p.y) / Math.max(1, hi - lo), run = Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]) + Math.abs(to.y - from.y);
    const d = Math.min(off, start);
    best = Math.min(best, on + (d < ON ? 0.5 * left * run : 0.5 * d + 0.5 * run));
  }
  return best;
}
