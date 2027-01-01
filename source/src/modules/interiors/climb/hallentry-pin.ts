import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import type { Bench } from '../gen/exitseat.ts';
import { clamp, segDist } from '../geom.ts';
import type { Door, Exit, Plan, Wall } from '../plan.ts';
import { tiedExit as stairExit } from './stairway-tie.ts';

export interface Hold { door: Entrance; room: string; at: XZ; n: XZ; width: number; moved?: boolean }
export interface Holds { list: Hold[]; had: XZ[] }

const holds = new WeakMap<InteriorFloor, Holds>(), held = new WeakMap<Door, Entrance[]>();
export const holdsOf = (f: InteriorFloor) => holds.get(f);
export const setHolds = (f: InteriorFloor, h: Holds | undefined) => { if (h?.list.length) holds.set(f, h); else holds.delete(f); };

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;
const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const closest = <T>(l: T[], f: (q: T) => number) => l.reduce<T | undefined>((m, q) => (m === undefined || f(q) < f(m) ? q : m), undefined);

export function heldExit(p: Plan, e: Entrance | undefined): Exit | undefined {
  return e && holds.has(p.floor) ? p.exits.find((x) => held.get(x.door)?.some((o) => same(o, e))) : undefined;
}

export const tiedExit = (p: Plan, e: Entrance | undefined) => heldExit(p, e) ?? stairExit(p, e);
export { tieStairway } from './stairway-tie.ts';

export function holdExits(p: Plan, bench: () => Bench) {
  const H = holds.get(p.floor);
  if (!H) return;
  try {
    const { cut, bound, through, arrivals, given } = bench();
    const W = (q: XZ) => p.frame.toWorld(q[0], q[1]);
    const exits = () => p.doors.filter((d) => d.kind === 'exit');
    const users = new Map<Door, Entrance[]>(), fresh = new Set<Door>();
    const before = new Map(exits().map((d) => {
      const w = W(d.at), e = closest(given, (q) => gap(q.at, w));
      return [d, bound.get(d) ?? (e && gap(e.at, w) < 25 ? [e] : [])] as const;
    }));
    const drop = (d: Door) => {
      const t = along(d.wall, d.at);
      d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - t) > 0.02);
      p.rooms[d.a].doors = p.rooms[d.a].doors.filter((o) => o !== d);
      p.doors = p.doors.filter((o) => o !== d);
      bound.delete(d); through.delete(d); arrivals.delete(d);
    };
    const done: { h: Hold; d: Door; e: Entrance }[] = [];
    for (const h of [...H.list].sort((a, b) => +!!a.moved - +!!b.moved)) {
      const e = given.find((q) => same(q, h.door)), r = p.rooms.find((q) => q.src.id === h.room);
      if (!e || !r) continue;
      const at = p.frame.toLocal(h.at[0], h.at[1]), tip = p.frame.toLocal(h.at[0] + h.n[0], h.at[1] + h.n[1]), n: XZ = [tip[0] - at[0], tip[1] - at[1]];
      let d: Door | null = closest(r.doors.filter((q) => q.kind === 'exit' && gap(q.at, at) < (h.moved ? 2.5 : 5)), (q) => gap(q.at, at)) ?? null;
      if (!d) {
        const walls = p.walls.filter((w) => (w.left < 0) !== (w.right < 0) && Math.max(w.left, w.right) === r.i && w.len >= 1.25)
          .map((w) => { const s = segDist(at[0], at[1], w.a, w.b), m = inward(w); return { w, t: s.t * w.len, d: s.d, c: s.d + (1 - (m[0] * n[0] + m[1] * n[1])) * 3 }; })
          .filter((c) => c.d < 4).sort((a, b) => a.c - b.c);
        for (const c of walls) {
          const width = clamp(h.width, 1.3, Math.max(1.3, Math.min(2.4, c.w.len - 0.4)));
          if ((d = cut(c.w, c.t, width, 'exit', undefined, c.w.len > width + 0.4 ? 0.2 : 0.05) ?? cut(c.w, c.t, 1.3, 'exit', undefined, 0.05))) { fresh.add(d); break; }
        }
      }
      if (!d) continue;
      users.set(d, [...(users.get(d) ?? []), e]);
      done.push({ h, d, e });
    }
    if (!done.some((q) => q.h.moved)) { for (const d of fresh) drop(d); return; }
    const moved = done.filter((q) => q.h.moved).map((q) => q.e), isMoved = (e: Entrance) => moved.some((q) => same(q, e));
    for (const o of exits()) {
      const mine = users.get(o), was = before.get(o) ?? [];
      if (mine) {
        const come = mine.filter(isMoved);
        if (!come.length) {
          if (fresh.has(o)) bound.set(o, mine);
          else if (bound.get(o)?.some(isMoved)) bound.set(o, [...bound.get(o)!.filter((q) => !isMoved(q)), ...mine.filter((q) => !bound.get(o)!.includes(q))]);
          continue;
        }
        const list = [...mine, ...was.filter((q) => !isMoved(q) && !mine.includes(q))].sort((a, b) => +!!b.main - +!!a.main);
        bound.set(o, list); held.set(o, come);
        if (come.length === mine.length) { through.delete(o); arrivals.delete(o); }
        continue;
      }
      const w = W(o.at), known = H.had.some((q) => gap(q, w) < 1.5);
      if (!known || (was.length && was.every(isMoved))) { drop(o); continue; }
      if (bound.get(o)?.some(isMoved)) bound.set(o, was.filter((q) => !isMoved(q)));
    }
  } catch (err) { console.warn('[interiors] could not hold entrances to their halls', err); }
}
