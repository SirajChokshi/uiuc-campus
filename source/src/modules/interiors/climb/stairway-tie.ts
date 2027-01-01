import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { Bench } from '../gen/exitseat.ts';
import { segDist } from '../geom.ts';
import type { Door, Exit, Plan } from '../plan.ts';

export interface Tie { door: Entrance; room: string; at: XZ; own?: boolean }
const ties = new WeakMap<InteriorFloor, Tie[]>(), held = new WeakMap<Door, Entrance[]>();
export const tiesOf = (f: InteriorFloor) => ties.get(f) ?? [];
export const setTies = (f: InteriorFloor, list: Tie[]) => { if (list.length) ties.set(f, list); else ties.delete(f); };

const waiting = new WeakMap<InteriorLayout, () => void>();
export const whenFitted = (L: InteriorLayout, run: () => void) => { waiting.set(L, run); };
export function afterFitting(L: InteriorLayout) { const run = waiting.get(L); waiting.delete(L); run?.(); }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;

export function tiedExit(p: Plan, e: Entrance | undefined): Exit | undefined {
  return e && ties.has(p.floor) ? p.exits.find((x) => held.get(x.door)?.some((o) => same(o, e))) : undefined;
}

export function tieStairway(p: Plan, bench: () => Bench) {
  const list = ties.get(p.floor);
  if (!list) return;
  try {
    const { cut, bound, through, arrivals, given } = bench();
    const W = (d: Door) => p.frame.toWorld(d.at[0], d.at[1]);
    const nearest = (l: Entrance[], at: XZ) => l.reduce<Entrance | undefined>((m, e) => (!m || gap(e.at, at) < gap(m.at, at) ? e : m), undefined);
    const users = new Map<Door, Entrance[]>();
    for (const t of [...list].sort((m, n) => +!!n.own - +!!m.own)) {
      const e = given.find((q) => same(q, t.door)), r = p.rooms.find((q) => q.src.id === t.room);
      if (!e || !r) continue;
      const at = p.frame.toLocal(t.at[0], t.at[1]);
      let d: Door | null = r.doors.filter((q) => q.kind === 'exit' && gap(q.at, at) < (t.own ? 3 : 6)).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0] ?? null;
      if (!d) {
        const walls = p.walls.filter((w) => (w.left < 0) !== (w.right < 0) && Math.max(w.left, w.right) === r.i && w.len >= 1.3)
          .map((w) => ({ w, ...segDist(at[0], at[1], w.a, w.b) })).filter((c) => c.d < 3).sort((m, n) => m.d - n.d);
        for (const c of walls) if ((d = cut(c.w, c.t * c.w.len, 1.6, 'exit'))) break;
      }
      if (!d) continue;
      users.set(d, [...(users.get(d) ?? []), e]);
      if (t.own) through.delete(d);
    }
    const pinned = [...users.values()].flat(), free = given.filter((e) => !pinned.includes(e));
    for (const o of p.doors.slice()) {
      if (o.kind !== 'exit') continue;
      const mine = users.get(o);
      if (mine) {
        const rest = (bound.get(o) ?? []).filter((q) => free.includes(q));
        bound.set(o, [...mine, ...rest]); held.set(o, mine);
        continue;
      }
      const was = bound.get(o), w = W(o), lead = was?.[0] ?? nearest(given, w);
      if (!lead || free.includes(lead) || (!was && gap(lead.at, w) >= 25)) continue;
      const rest = (was ?? []).filter((q) => free.includes(q));
      if (rest.length) { bound.set(o, rest); continue; }
      const moved = list.some((t) => t.own && same(t.door, lead));
      if (moved && gap(lead.at, w) < 10 && p.rooms[o.a].doors.some((q) => q !== o)) {
        const s = segDist(o.at[0], o.at[1], o.wall.a, o.wall.b).t * o.wall.len;
        o.wall.cuts = o.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - s) > 0.02);
        p.rooms[o.a].doors = p.rooms[o.a].doors.filter((q) => q !== o);
        p.doors = p.doors.filter((q) => q !== o);
        bound.delete(o); through.delete(o); arrivals.delete(o);
        continue;
      }
      const heir = nearest(given.filter((e) => !list.some((t) => t.own && same(t.door, e))), w);
      if (heir && gap(heir.at, w) < 25) bound.set(o, [heir]);
    }
  } catch (err) { console.warn('[interiors] could not hold entrances to their exits', err); }
}
