
import { outlook } from '../../core/outlook.ts';
import { exitShell } from '../../core/hillclimb/walkin-exit-shell.ts';
import { scenery, street } from '../../core/hillclimb/walkin-street.ts';
import { Bridge, pickView, type Viewed as Hero } from './blur/heroview.ts';

const EXTRA = { tris: 150000, calls: 50 };
const WITHIN = 150;

const goals = new WeakMap<Hero, number>();
const held = new Map<Hero, number>();
let on = false;

const last = (h: Hero) => Math.max(...h.slots.keys());

let missing: [Hero, number][] = [];
let memory = 0, top = false;
let bridge = new Bridge<Hero>(() => {});

export function choosing<T>(order: () => T, live: Hero[]): T {
  if (!on && !outlook.thin) return order();
  const drawn = [...held].map(([h, k]) => { const was = h.shown; h.shown = k; return [h, was] as const; });
  let out: T;
  try { out = order(); } finally { for (const [h, was] of drawn) h.shown = was; }
  const again = on;
  on = outlook.thin;
  missing = on ? pickView(live, EXTRA, WITHIN, goals, memory, again, top) : [];
  if (on) bridge.plan(missing); else bridge.clear();
  return out;
}

export function fetchInside<H extends Hero>(start: (h: H, k: number) => boolean) {
  for (const [h, k] of missing) if (!h.slots.has(k) && !start(h as H, k)) break;
}

export function seenInside(h: Hero, pick: number) {
  if (!on || pick < 0 || h.inset || (h.hidden && (exitShell.whole || h.slots.get(pick)?.p.outdoors))) { if (held.size) held.delete(h); return pick; }
  held.set(h, pick);
  const goal = goals.get(h) ?? h.levels.length - 1;
  if (street.hero?.(h)) return pick;
  if (pick === 0 && !h.slots.has(goal) && bridge.holds(h)) return pick;
  if (goal <= pick) return pick;
  let best = -1;
  for (const k of h.slots.keys()) if (k >= goal && (best < 0 || k < best)) best = k;
  return best < 0 ? Math.max(pick, last(h)) : best;
}

export const heldLevel = (h: Hero) => (held.size ? held.get(h) : undefined);

export function keepsShade(h: Hero) {
  if (!held.size) return false;
  const k = held.get(h);
  return k !== undefined && k < h.shown && k < h.levels.length - 1;
}

export function followOutlook(redo: () => void, budget = 0, best = false) {
  on = false; held.clear(); missing = []; memory = budget; top = best;
  bridge.clear(); bridge = new Bridge(redo);
  outlook.follow.add(scenery('heroes', redo));
}
