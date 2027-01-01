import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { AuthoredWay, FloorInfo, FloorSurvey, InteriorFloor, InteriorLayout } from '../../interiors/api.ts';
import type { FloorLeg } from '../api.ts';
import type { Authored } from '../authored.ts';
import type { Footing } from '../footing.ts';
import { dist, segGap, type Walks } from '../grid.ts';
import { PerFloor } from '../people-pfloor/held.ts';
import { leads, usable } from '../reach.ts';
import type { Hall } from '../rooms.ts';

type Kind = NonNullable<FloorLeg['way']>['kind'];
interface End { at: XZ; way?: FloorLeg['way'] }
export interface Storey {
  key: object;
  W: Walks | null;
  guess(to: XZ): number | null;
  end(me: XZ, to: XZ, level: number | null): End | null;
}
interface Held { to: XZ; level: number | null; end: End | null; from: XZ; path: XZ[]; t: number; job: Generator<void, XZ[] | null> | null }

const SLICE = 1;
const LIMIT = 150000;

const cheapest = <T>(list: readonly T[], cost: (t: T) => number) => {
  let best: T | undefined, bc = Infinity;
  for (const t of list) { const c = cost(t); if (c < bc) { bc = c; best = t; } }
  return best;
};
const holds = (rooms: readonly { polygon?: XZ[][]; kind?: string }[] | undefined, [x, z]: XZ) => !!rooms?.some((r) => r?.polygon?.[0] && r.kind !== 'void' && inPolygon(r.polygon, x, z));
function off(p: XZ, path: XZ[]) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, segGap(p, path[i - 1], path[i]));
  return best;
}
function snap(W: Walks, p: XZ, part: number, r: number): XZ | null {
  const k = W.near(p, r, (c) => !part || W.part[c] === part);
  return k < 0 ? null : W.at(k);
}
const climb = (kind: Kind, from: number, to: number): FloorLeg['way'] => (to === from ? { kind } : { kind, up: to > from });

export function surveyed(L: InteriorLayout, f: FloorInfo, hall: Hall, part: number): Storey {
  const W = hall.W, here = f.level, floors = (L.floors ?? []).filter(Boolean);
  const now = floors.find((q) => q.level === here);
  type Way = FloorSurvey['ways'][number];
  const spot = (w: Way): XZ => (dist(w.at, w.land) > w.radius - 0.6 ? w.at : w.land);
  const up = (me: XZ, to: XZ, level: number): End | null => {
    const far = Math.abs(level - here);
    const w = cheapest(leads(L, hall, here, level, part), (q) => dist(me, q.at) + dist(q.at, to) * 0.7 - (q.kind === 'elevator' && far > 1 ? 25 : 0));
    return w ? { at: spot(w), way: climb(w.kind, here, level) } : null;
  };
  const anyExit = floors.some((q) => q.openings?.some((o) => o.kind === 'exit'));
  const exits = (anyExit ? floors.filter((q) => q.openings?.some((o) => o.kind === 'exit')) : floors.filter((q) => !q.basement).sort((a, b) => a.level - b.level).slice(0, 1)) as InteriorFloor[];
  return {
    key: hall, W,
    guess(to) {
      if (now?.basement) return null;
      if (W.roomAt(to) >= 0 || holds(now?.rooms, to)) return here;
      return cheapest(floors.filter((q) => q.level !== here && !q.basement && holds(q.rooms, to)), (q) => Math.abs(q.level - here))?.level ?? null;
    },
    end(me, to, level) {
      if (level === here) return { at: to };
      if (level !== null) return up(me, to, level);
      const door = cheapest(hall.survey.ways.filter((w) => w.kind === 'exit' && usable(W, part, w)), (w) => dist(me, w.land) * 1.5 + dist(w.at, to));
      if (door) return { at: spot(door), way: { kind: 'exit' } };
      const out = cheapest(exits.filter((q) => q.level !== here), (q) => Math.abs(q.level - here));
      return out ? up(me, to, out.level) : null;
    },
  };
}

const madeKeys = new WeakMap<Authored, Map<number, object>>();
export function authored(au: Authored, here: number, F: Footing | null, part: number): Storey {
  const s = au.s, W = F?.W ?? null;
  let keys = madeKeys.get(au);
  if (!keys) madeKeys.set(au, (keys = new Map()));
  if (!keys.has(here)) keys.set(here, {});
  const ok = (w: AuthoredWay) => au.canUse(F, part, w);
  const via = (w: AuthoredWay | null | undefined): End | null => (w ? { at: w.at, way: w.to ? climb(w.kind, here, w.to.level) : { kind: w.kind } } : null);
  const up = (me: XZ, to: XZ, level: number) => via(au.toward(here, level, me, to, ok) ?? au.toward(here, level, me, to));
  const doors = s.ways.filter((w) => w.kind === 'exit' && !w.beyond);
  const sunk = (l: number) => l < 0 && l < s.entry.level;
  return {
    key: F ?? keys.get(here)!, W,
    guess(to) {
      if (sunk(here)) return null;
      if (au.roomAt(here, to) || (W && W.near(to, 1) >= 0)) return here;
      return cheapest(s.levels.filter((l) => l.level !== here && !sunk(l.level) && au.roomAt(l.level, to)), (l) => Math.abs(l.level - here))?.level ?? null;
    },
    end(me, to, level) {
      if (level === here) return { at: to };
      if (level !== null) return up(me, to, level);
      const cost = (w: AuthoredWay) => dist(me, w.at) * 1.5 + dist(w.at, to) + (w.faint ? 30 : 0);
      const mine = doors.filter((w) => w.level === here);
      const door = cheapest(mine.filter(ok), cost);
      if (door) return via(door);
      const other = cheapest(doors.filter((w) => w.level !== here && au.toward(here, w.level, me, w.at, ok)), (w) => Math.abs(w.level - here) * 50 + dist(w.at, to));
      if (other) return up(me, other.at, other.level);
      if (mine.length) return via(cheapest(mine, cost));
      const on = cheapest(s.ways.filter((w) => w.beyond && w.to), (w) => Math.abs(w.level - here) * 50 + dist(w.at, to));
      if (on) return on.level === here ? { at: on.at, way: { kind: 'door' } } : up(me, on.at, on.level);
      return s.entry.level !== here ? up(me, s.entry.at, s.entry.level) : null;
    },
  };
}

export class Wayfinder {
  private held = new PerFloor<Held>();

  follow(slot: string, S: Storey, me: XZ, to: XZ, said: number | null | undefined, now: number): FloorLeg | null {
    let h = this.held.get(S.key, slot);
    const same = !!h && dist(h.to, to) < 1 && (said === undefined || said === h.level);
    if (!same || (!h!.job && now > h!.t && dist(h!.from, me) > 3 && off(me, h!.path) > 2.5)) {
      const level = said !== undefined ? said : same ? h!.level : S.guess(to);
      const keep = same && h!.end && (!S.W || S.W.partNear(h!.end.at, 4) === S.W.partNear(me, 4) || !h!.end.way);
      const end = keep ? h!.end : S.end(me, to, level);
      const path = same && end && h!.end && dist(end.at, h!.end.at) < 0.5 ? h!.path : [];
      h = { to: same ? h!.to : to, level, end, from: me, path, t: now + 1.5, job: end && S.W ? search(S.W, me, end.at) : null };
      this.held.set(S.key, slot, h);
    }
    h = h!;
    if (!h.end) return null;
    if (h.job) {
      const stop = performance.now() + SLICE;
      do {
        const q = h.job.next();
        if (q.done) { h.path = q.value ?? []; h.job = null; break; }
      } while (performance.now() < stop);
    }
    return { at: h.end.at, level: h.level, path: h.path, ...(h.end.way && { way: h.end.way }), ...(h.job && { pending: true }) };
  }
}

function search(W: Walks, me: XZ, to: XZ) {
  const a = snap(W, me, 0, 5);
  if (!a) return null;
  const b = snap(W, to, W.partAt(a), 6);
  return b ? W.routing(a, b, { limit: LIMIT }) : null;
}
