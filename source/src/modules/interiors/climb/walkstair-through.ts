
import { edgeDist, inPoly } from '../geom.ts';
import { coreDoor } from './staircore-spec.ts';
import { aheadOf, PAST, sideAfter, sideOf, type WalkStair } from './walkstair-spec.ts';

type P = { x: number; y: number; z: number };

const BESIDE = 0.4;
const LEVEL = 1.4;
const STEP = 1.5;

export const zoneOf = (w: Pick<WalkStair, 'landing'>) => w.landing + 3;
const onLanding = (w: WalkStair, p: P) => {
  const a = aheadOf(w, p.x, p.z);
  return a > 0 && a <= w.landing && Math.abs(sideOf(w, p.x, p.z)) < w.width / 2 + BESIDE && Math.abs(p.y - w.y) < 0.8;
};

function before(w: WalkStair, p: P) {
  if (aheadOf(w, p.x, p.z) > 0.05) return false;
  if (w.level) {
    const core = coreDoor(w.hop)?.core;
    return Math.abs(p.y - w.y) < LEVEL && ((!!core && inPoly(core.outline, p.x, p.z)) || (aheadOf(w, p.x, p.z) > -1.5 && Math.abs(sideOf(w, p.x, p.z)) < w.width / 2 + BESIDE));
  }
  const lo = Math.min(w.y, w.hop.at.y), hi = Math.max(w.y, w.hop.at.y);
  return p.y > lo - 0.8 && p.y < hi + LEVEL && (inPoly([w.well], p.x, p.z) || edgeDist([w.well], p.x, p.z) < 0.6 || Math.hypot(p.x - w.hop.at.at[0], p.z - w.hop.at.at[1]) < 1.5);
}

export function goesThrough(w: WalkStair, a: P, b: P) {
  const u = aheadOf(w, a.x, a.z), v = aheadOf(w, b.x, b.z);
  if (v <= 0 || u > 0) return false;
  const t = -u / (v - u), s = sideOf(w, a.x, a.z) + (sideOf(w, b.x, b.z) - sideOf(w, a.x, a.z)) * t, y = a.y + (b.y - a.y) * t;
  const long = Math.hypot(b.x - a.x, b.z - a.z) > STEP;
  if (long && !onLanding(w, b)) return false;
  if (Math.abs(s) < w.width / 2 + BESIDE && Math.abs(y - w.y) < LEVEL) return true;
  return long && before(w, a);
}

export class Through {
  private last: P | null = null;
  private went = new Set<WalkStair>();

  reset() { this.last = null; this.went.clear(); }

  follow(list: readonly WalkStair[], p: P, on: WalkStair | null = null) {
    const a = this.last;
    for (const w of list) {
      const v = aheadOf(w, p.x, p.z);
      if (v <= 0 || v > zoneOf(w) + 1 || Math.abs(p.y - w.y) > LEVEL + 0.5) { this.went.delete(w); continue; }
      if (this.went.has(w)) continue;
      if (!a) { if (onLanding(w, p)) this.went.add(w); continue; }
      if (goesThrough(w, a, p) || (on === w && aheadOf(w, a.x, a.z) <= 0 && onLanding(w, p))) this.went.add(w);
      else if (onLanding(w, p) && Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) > STEP * 2 && sideAfter(w, 'authored', a) !== 'generated') this.went.add(w);
    }
    this.last = { x: p.x, y: p.y, z: p.z };
  }

  crossed(w: WalkStair, p: P) {
    if (!this.went.has(w)) return false;
    if (sideAfter(w, 'authored', p) === 'generated') return true;
    return aheadOf(w, p.x, p.z) > PAST && Math.abs(p.y - w.y) < 0.8;
  }
}
