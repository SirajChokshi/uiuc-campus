import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { VEHICLES } from '../../../core/intrusion.ts';
import type { InteriorLayout } from '../api.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { rayOf, sameDoor, type Bench } from '../gen/exitseat.ts';
import { segDist } from '../geom.ts';
import { hostOf, keeps } from '../intrusion-rules.ts';
import type { Kind } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

const HOMES = /^(apartments?|residential|house|greek_house|dorm|dormitory|residence|mixed_use|hotel|condo\w*|townhouse)$/;
const BESIDE = 6;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const side = (w: Wall) => Math.max(w.left, w.right);

interface Watched { id: string; doors: Entrance[]; open: Entrance[] }
const watched = new WeakMap<InteriorLayout, Watched>();
const shut = new Map<string, { doors: Entrance[]; open: Entrance[] }>();
let changed: () => void = () => {};

export function onVehicleDoors(fn: () => void) { changed = fn; }

const isDrive = (e: Entrance) => (e.kind === 'garage' || e.kind === 'loading') && !e.main;
const WRONG = new Set<Kind>(['office', 'open_office', 'meeting', 'classroom', 'lecture', 'computer_lab', 'restroom', 'bathroom', 'lounge', 'living', 'bedroom', 'dorm', 'apartment', 'dining', 'dining_room', 'library', 'game_room', 'cafe', 'restaurant', 'bar', 'elevator', 'stairs']);
const hallish = (k: Kind) => k === 'corridor' || k === 'lobby' || k === 'hall';

export function watchVehicleDoors(b: Building, L: InteriorLayout, ents: Entrance[], skip: boolean) {
  if (skip || fitSkips(b.id) || L.provenance?.status === 'fixture') return;
  const homes = HOMES.test(String(L.kind || b.kind || '').toLowerCase());
  const doors = ents.filter((e) => isDrive(e) && !(homes && e.kind === 'garage')), open = ents.filter((e) => !isDrive(e)).sort((m, n) => +!!n.main - +!!m.main);
  if (doors.length && open.length) watched.set(L, { id: b.id, doors, open });
}

export const mayBeClosed = (L: InteriorLayout, e: Entrance | undefined) => !!e && !!watched.get(L)?.doors.some((d) => sameDoor(d, e));
export const isClosed = (id: string, e: Entrance) => isDrive(e) && !!shut.get(id)?.doors.some((d) => sameDoor(d, e));
export const wayAround = (id: string, e: Entrance) => shut.get(id)?.open.slice().sort((m, n) => gap(m.at, e.at) - gap(n.at, e.at))[0];
export const doorsLeft = (id: string) => shut.get(id)?.open;

export function fitVehicleDoors(p: Plan, L: InteriorLayout, b: Building, bench: () => Bench) {
  const W = watched.get(L);
  if (!W) return;
  const { cut, bound, through, arrivals, given, open } = bench();
  const host = hostOf(b, L.kind);
  const parks = (r: PRoom | undefined) => !!r && (r.kind === 'garage' || r.kind === 'workshop' || (keeps(r.src, r.kind, host) & VEHICLES) !== 0 || /ramp|drive ?way|drive[- ]?through|loading|dock|receiving|shipping|bay\b/i.test(`${r.src.kind} ${r.src.name ?? ''}`));
  const roomy = (r: PRoom) => parks(r) && r.area >= 40 && !r.src.home;
  const world = (d: Door) => p.frame.toWorld(d.at[0], d.at[1]);
  const exits = () => p.doors.filter((d) => d.kind === 'exit');
  const serves = (d: Door): Entrance[] => {
    const tie = bound.get(d);
    if (tie) return tie;
    const at = world(d), e = given.slice().sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
    return e && (gap(e.at, at) < 25 || !open(...p.frame.toWorld(d.at[0] - d.n[0] * 1.8, d.at[1] - d.n[1] * 1.8))) ? [e] : [];
  };
  const body = (i: number) => {
    const seen = new Set([i]), q = [i];
    for (const u of q) for (const d of p.rooms[u].doors) if (d.b >= 0 && !seen.has(across(d, u))) { seen.add(across(d, u)); q.push(across(d, u)); }
    return seen;
  };
  const drop = (d: Door) => {
    const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
    d.wall.cuts = d.wall.cuts.filter((c) => c.kind !== 'exit' || Math.abs((c.t0 + c.t1) / 2 - t) > 0.01);
    p.rooms[d.a].doors = p.rooms[d.a].doors.filter((o) => o !== d);
    p.doors = p.doors.filter((o) => o !== d);
    bound.delete(d); through.delete(d); arrivals.delete(d);
  };
  const intoBay = (e: Entrance, within: Set<number>): Door | null => {
    const { at, n } = rayOf(p.frame, e);
    const had = exits().filter((d) => roomy(p.rooms[d.a]) && within.has(d.a) && gap(d.at, at) < BESIDE + 4).sort((m, o) => gap(m.at, at) - gap(o.at, at))[0];
    if (had) return had;
    const spots = p.walls.filter((w) => (w.left < 0) !== (w.right < 0) && w.len >= 2 && within.has(side(w)) && roomy(p.rooms[side(w)]))
      .map((w) => ({ w, s: segDist(at[0], at[1], w.a, w.b), face: (w.left >= 0 ? 1 : -1) * (-w.dz * n[0] + w.dx * n[1]) }))
      .filter((c) => c.s.d < BESIDE && c.face > 0.7).sort((m, o) => m.s.d - o.s.d);
    for (const { w, s } of spots) {
      const d = cut(w, s.t * w.len, Math.min(3, w.len - 0.3), 'exit');
      if (d) return d;
    }
    return null;
  };

  const closed: Entrance[] = [];
  for (const e of given) {
    if (!W.doors.some((d) => sameDoor(d, e))) continue;
    const all = exits(), mine = all.filter((d) => serves(d).some((o) => sameDoor(o, e)));
    const used = mine.slice().sort((m, o) => gap(world(m), e.at) - gap(world(o), e.at))[0] ?? all.slice().sort((m, o) => gap(world(m), e.at) - gap(world(o), e.at))[0];
    if (!used || parks(p.rooms[used.a])) continue;
    const k = p.rooms[used.a].kind;
    if (!WRONG.has(k) && !hallish(k)) continue;
    const within = body(used.a);
    const own = mine.filter((d) => (d === used || gap(world(d), e.at) < 6) && serves(d).every(isDrive) && !parks(p.rooms[d.a]) && (WRONG.has(p.rooms[d.a].kind) || hallish(p.rooms[d.a].kind)));
    const others = all.filter((d) => !own.includes(d) && within.has(d.a));
    const strip = p.rooms[used.a];
    if (own.includes(used) && strip.kind === 'corridor') {
      let past: PRoom | undefined;
      for (let t = 0.5; t <= 3 && !past; t += 0.25) { const r = p.rooms[p.roomAt(used.at[0] + used.n[0] * t, used.at[1] + used.n[1] * t)]; if (r && r !== strip) past = r; }
      if (past && roomy(past) && within.has(past.i) && strip.doors.some((d) => d.b >= 0 && across(d, strip.i) === past.i)) { arrivals.delete(used); through.set(used, past.i); continue; }
    }
    const to = intoBay(e, within);
    if (!to && (!others.length || !WRONG.has(k))) continue;
    for (const d of own) drop(d);
    for (const d of mine) if (!own.includes(d)) { const rest = serves(d).filter((o) => !sameDoor(o, e)); if (rest.length) bound.set(d, rest); else bound.delete(d); }
    if (to) bound.set(to, [...(all.includes(to) ? serves(to) : []), e]);
    else closed.push(e);
  }
  if (!closed.length) return;
  for (const d of exits()) {
    if (bound.has(d)) continue;
    const at = world(d), near = given.slice().sort((m, o) => gap(m.at, at) - gap(o.at, at))[0];
    if (!near || !closed.includes(near)) continue;
    const alt = given.filter((o) => !closed.includes(o)).sort((m, o) => gap(m.at, at) - gap(o.at, at))[0];
    if (alt) bound.set(d, [alt]);
  }
  const was = shut.get(W.id), doors = [...(was?.doors ?? []).filter((d) => !closed.some((c) => sameDoor(c, d))), ...closed];
  shut.set(W.id, { doors, open: W.open });
  if (!was || was.doors.length !== doors.length) changed();
}
