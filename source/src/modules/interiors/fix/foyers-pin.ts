import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import type { Bench } from '../gen/exitseat.ts';
import { clamp, segDist } from '../geom.ts';
import type { Door, Exit, Plan, Wall } from '../plan.ts';

export interface Pin { door: Entrance; at: XZ; n: XZ; room: string; width: number;   also?: Entrance[] }
export interface Pins { list: Pin[]; hold: { door: Entrance; at: XZ }[]; had: XZ[] }

const pins = new WeakMap<InteriorFloor, Pins>();
const pinned = new WeakMap<Door, Entrance[]>();
export const pinsOf = (f: InteriorFloor): Pins | undefined => pins.get(f);
export const setPins = (f: InteriorFloor, p: Pins | undefined) => { if (p?.list.length) pins.set(f, p); else pins.delete(f); };

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;
const tie = (d: Door, e: Entrance) => pinned.set(d, [...(pinned.get(d) ?? []), e]);
const inward = (w: Wall): XZ => (w.left >= 0 ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const closest = <T>(l: T[], f: (q: T) => number) => l.reduce<T | undefined>((m, q) => (m === undefined || f(q) < f(m) ? q : m), undefined);

export const pinnedExit = (p: Plan, e: Entrance): Exit | undefined => (pins.has(p.floor) ? p.exits.find((x) => pinned.get(x.door)?.some((o) => same(o, e))) : undefined);

export function pinFoyers(p: Plan, bench: () => Bench, seated: (d: Door) => Entrance[], kept: Entrance[]) {
  const P = pins.get(p.floor);
  if (!P) return;
  const { cut, bound, through, arrivals, given } = bench();
  const W = (q: XZ) => p.frame.toWorld(q[0], q[1]), L = (q: XZ) => p.frame.toLocal(q[0], q[1]);
  const exits = () => p.doors.filter((d) => d.kind === 'exit');
  const users = (d: Door): Entrance[] => {
    const tied = bound.get(d) ?? (given.length ? [closest(given, (q) => gap(q.at, W(d.at)))!].filter((e) => gap(e.at, W(d.at)) < 25) : []);
    return [...tied, ...seated(d).filter((e) => !tied.some((o) => same(o, e)))];
  };
  const drop = (d: Door) => {
    const t = along(d.wall, d.at);
    d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - t) > 0.01);
    p.rooms[d.a].doors = p.rooms[d.a].doors.filter((o) => o !== d);
    p.doors = p.doors.filter((o) => o !== d);
    bound.delete(d); through.delete(d); arrivals.delete(d);
  };
  const isPinned = (e: Entrance) => P.list.some((q) => same(q.door, e) || q.also?.some((o) => same(o, e)));

  for (const h of P.hold) {
    if (isPinned(h.door)) continue;
    const d = closest(exits(), (q) => gap(W(q.at), h.at));
    if (!d || gap(W(d.at), h.at) > 1.5) continue;
    tie(d, h.door);
    const was = users(d).filter((e) => !isPinned(e));
    bound.set(d, was.some((e) => same(e, h.door)) ? was : [...was, h.door]);
  }
  const spare = (d: Door) => !pinned.has(d) && !users(d).some((e) => !isPinned(e) && (kept.some((k) => same(k, e)) || P.hold.some((h) => same(h.door, e))));
  for (const d of exits()) if (spare(d) && !P.had.some((q) => gap(q, W(d.at)) < 1.5)) drop(d);

  for (const q of P.list) {
    const r = p.rooms.find((o) => o.src.id === q.room);
    if (!r) continue;
    const at = L(q.at), tip = L([q.at[0] + q.n[0], q.at[1] + q.n[1]]), n: XZ = [tip[0] - at[0], tip[1] - at[1]];
    const mine = (e: Entrance) => same(e, q.door) || !!q.also?.some((o) => same(o, e));
    for (const d of exits()) if (spare(d) && (users(d).some(mine) || (d.a === r.i && gap(d.at, at) < 6))) drop(d);
    let best: { w: Wall; t: number } | undefined, bs = 6;
    for (const w of p.walls) {
      if ((w.left < 0) === (w.right < 0) || Math.max(w.left, w.right) !== r.i || w.len < 1.2) continue;
      const m = inward(w), s = segDist(at[0], at[1], w.a, w.b);
      const sc = s.d + (1 - (m[0] * n[0] + m[1] * n[1])) * 2 + (w.len < 1.5 ? 0.5 : 0);
      if (sc < bs) { bs = sc; best = { w, t: s.t * w.len }; }
    }
    if (!best) continue;
    const width = clamp(q.width, 1.3, Math.max(1.3, Math.min(2.6, best.w.len - 0.3)));
    const d = cut(best.w, best.t, width, 'exit', undefined, 0.1) ?? cut(best.w, best.w.len / 2, 1.3, 'exit', undefined, 0.05);
    if (!d) continue;
    for (const o of exits()) {
      const l = bound.get(o);
      if (l?.some(mine) && l.some((e) => !mine(e))) bound.set(o, l.filter((e) => !mine(e)));
    }
    bound.set(d, [q.door, ...(q.also ?? [])]);
    for (const e of bound.get(d)!) tie(d, e);
    if (q.door.main) p.doors = [d, ...p.doors.filter((o) => o !== d)];
  }
}
