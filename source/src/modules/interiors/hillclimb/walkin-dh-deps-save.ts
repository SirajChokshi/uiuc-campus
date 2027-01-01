import type { SavedInterior } from '../../../core/indoor-save.ts';
import type { Hero } from '../hero.ts';
import { levelOf, roomIn, type HeroSpec, type Place } from '../hero-spec.ts';
import { shiftOn } from './walkin-dh-deps.ts';

const KEPT = 0.7;
const REACH = 2;
const ROUND = 0.015;

export function movedSince(spec: HeroSpec, at: SavedInterior, raw?: unknown): number {
  const l = levelOf(spec, at.level);
  if (!l) return 0;
  const d = at.floor !== undefined ? l.y - at.floor : shiftOn(spec, at.level, raw);
  return Math.abs(d) < ROUND ? 0 : d;
}

export const keptFloor = (spec: HeroSpec, level: number): { floor?: number } => {
  const l = levelOf(spec, level);
  return l ? { floor: Math.round(l.y * 100) / 100 } : {};
};

type Probe = (x: number, y: number, z: number, up?: number, down?: number) => number | undefined;

export function resettle(spec: HeroSpec, p: Place, floorAt: Probe, footing: Probe): Place {
  const [x, z] = p.at, l = levelOf(spec, p.level);
  if (!l) return p;
  const here = floorAt(x, p.y, z);
  if (here !== undefined && Math.abs(here - p.y) <= KEPT) return p;
  const r = roomIn(l, x, z, p.y), i = spec.levels.indexOf(l), next = spec.levels[i + 1];
  const lo = Math.max(p.y - REACH, Math.min(l.low, r?.y ?? l.y) - 1), hi = Math.min(p.y + REACH, next ? Math.max(next.y - 0.3, r ? r.y + 0.3 : -Infinity) : l.y + l.floor.height);
  let best: number | undefined;
  for (let top = hi; top > lo;) {
    const f = floorAt(x, top, z, 0, top - lo);
    if (f === undefined) break;
    if ((best === undefined || Math.abs(f - p.y) < Math.abs(best - p.y)) && footing(x, f, z) !== undefined) best = f;
    top = f - 0.1;
  }
  return best === undefined ? p : { ...p, y: best };
}

const pending = new WeakMap<Place, (p: Place) => void>();

export function resettleOnArrival(p: Place, done: (q: Place) => void) { pending.set(p, done); }

export function arrival(h: Hero, p: Place): Place {
  const done = pending.get(p);
  if (!done || !h.colliders.length) return p;
  pending.delete(p);
  const q = resettle(h.spec, p, (x, y, z, up, down) => h['floorAt'](x, y, z, up, down), (x, y, z) => h['footing'](x, y, z));
  done(q);
  return q;
}
