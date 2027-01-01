import { clamp } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import { kind, type Host, type Incident, type PlaceKind, type PlanCtx, type Slice, type Spot } from '../api.ts';
import { blockade } from './blockade.ts';
import { entry, type Entry } from './contest.ts';
import { cutin } from './cutin.ts';
import { race } from './race.ts';
import { steal } from './steal.ts';

type Variant = 'cutin' | 'race' | 'blockade' | 'steal';
interface Def { fits: PlaceKind[]; seconds: number;   room: number; make(h: Host, s: Spot<Entry | null>): Incident }
const DEFS: Record<Variant, Def> = {
  cutin: { fits: ['street', 'greek', 'shops', 'dorm'], seconds: 20, room: 160, make: cutin },
  race: { fits: ['sports', 'engineering', 'street'], seconds: 24, room: 260, make: race },
  blockade: { fits: ['arts', 'library', 'class', 'quad'], seconds: 20, room: 140, make: blockade },
  steal: { fits: ['food', 'shops', 'quad', 'dorm'], seconds: 22, room: 150, make: steal },
};
const ALL = Object.keys(DEFS) as Variant[];
const FINALE = 170;
const LEAD = 100;

function plan(p: PlanCtx, v: Variant): Spot<Entry | null> | null {
  const d = DEFS[v], forced = !!p.variant, last = p.path.length - FINALE - d.room;
  const at = (s: number, data: Entry | null = null): Spot<Entry | null> => { const q = p.on(s).at; return { s, at: q, place: p.place(q), variant: v, seconds: d.seconds, data }; };
  const opens = (s: number, data: Entry | null = null) => at(s + LEAD, data);
  const s0 = clamp(p.from - 30 + p.rng() * Math.min(40, Math.max(0, p.to - p.from)), 90, Math.max(90, last));
  if (!forced && (p.from - 30 > last || (p.halt !== undefined && p.halt - s0 < Math.min(d.room, 110)))) return null;
  switch (v) {
    case 'cutin': {
      const e = entry(p.roads.sites, p.path, s0 + 55, s0 + 150, p.rng);
      return e ? opens(e.j - 60, e) : forced ? opens(s0) : null;
    }
    case 'race': {
      const e = entry(p.roads.sites, p.path, s0 + 45, Math.min(s0 + 130, last + 60), p.rng);
      return e ? opens(e.j - 40, e) : opens(s0);
    }
    case 'blockade': {
      for (let i = 0; i < 10; i++) {
        const s = s0 + LEAD + 20 + i * 12;
        if (s > last && !forced) break;
        if ([-20, -8, 4, 16].every((u) => kit.bendAt(p.path, s + u, 10) < 0.15)) return at(s);
      }
      return forced ? at(s0 + LEAD + 20) : null;
    }
    case 'steal': {
      const c = p.crowds?.find((u) => u > s0 + 70 && u < Math.min(s0 + 260, (p.halt ?? last) + 20));
      return c !== undefined ? opens(c - 140) : p.crowds && !forced ? null : opens(s0);
    }
    default: { const never: never = v; return never; }
  }
}

const rival = kind<Entry | null>({
  id: 'rival', variants: ALL, raid: true, solo: true, lead: LEAD, stage: 400, limit: 75,
  plan(p) {
    if (p.variant) return plan(p, ALL.includes(p.variant as Variant) ? (p.variant as Variant) : 'cutin');
    const here = p.place(p.on(p.from).at).kind;
    const order = ALL.map((v) => ({ v, k: p.rng() + (DEFS[v].fits.includes(here) ? 0.5 : 0) - p.used.filter((u) => u === v).length * 3 })).sort((a, b) => b.k - a.k);
    for (const { v } of order) { const s = plan(p, v); if (s) return s; }
    return null;
  },
  make: (h, spot) => DEFS[spot.variant as Variant].make(h, spot),
});

export const slice: Slice = { looks: ['balloons', 'crate', 'flag', 'arch', 'sign'], kinds: [rival] };
