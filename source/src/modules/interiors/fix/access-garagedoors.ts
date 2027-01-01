import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { VEHICLES } from '../../../core/intrusion.ts';
import type { InteriorLayout } from '../api.ts';
import { rayOf, sameDoor, type Bench } from '../gen/exitseat.ts';
import { segDist } from '../geom.ts';
import { hostOf, keeps } from '../intrusion-rules.ts';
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

export function onGarageDoors(fn: () => void) { changed = fn; }

const isDrive = (e: Entrance) => e.kind === 'garage' && !e.main;

export function watchGarageDoors(b: Building, L: InteriorLayout, ents: Entrance[], skip: boolean) {
  if (skip || L.provenance?.status === 'fixture' || !HOMES.test(String(L.kind || b.kind || '').toLowerCase())) return;
  const doors = ents.filter(isDrive), open = ents.filter((e) => !isDrive(e));
  if (doors.length && open.length) watched.set(L, { id: b.id, doors, open });
}

export const mayBeShut = (L: InteriorLayout, e: Entrance | undefined) => !!e && !!watched.get(L)?.doors.some((d) => sameDoor(d, e));
export const isShut = (id: string, e: Entrance) => e.kind === 'garage' && !!shut.get(id)?.doors.some((d) => sameDoor(d, e));
const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export function shutNote(id: string, e: Entrance) {
  const to = shut.get(id)?.open.slice().sort((m, n) => gap(m.at, e.at) - gap(n.at, e.at))[0];
  if (!to) return 'That garage door is closed. Try another entrance.';
  const m = gap(to.at, e.at);
  if (m < 8) return 'That garage door is closed. Try the entrance beside it.';
  const k = Math.round(Math.atan2(to.at[0] - e.at[0], e.at[1] - to.at[1]) / (Math.PI / 4));
  return `That garage door is closed. Try the entrance ${Math.round(m / 5) * 5} m to the ${POINTS[(k + 8) % 8]}.`;
}
export const openDoors = (id: string) => shut.get(id)?.open;

export function fitGarageDoors(p: Plan, L: InteriorLayout, b: Building, bench: () => Bench) {
  const W = watched.get(L);
  if (!W) return;
  const { cut, bound, through, arrivals, given, open } = bench();
  const host = hostOf(b, L.kind);
  const parks = (r: PRoom | undefined) => !!r && (r.kind === 'garage' || r.kind === 'workshop' || (keeps(r.src, r.kind, host) & VEHICLES) !== 0 || /\b(ramp|drive ?way|drive[- ]?through|loading)\b/i.test(`${r.src.kind} ${r.src.name ?? ''}`));
  const roomy = (r: PRoom) => parks(r) && r.area >= 100;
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
  const intoGarage = (e: Entrance, within: Set<number>): Door | null => {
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
    const within = body(used.a);
    const own = mine.filter((d) => serves(d).every(isDrive) && !parks(p.rooms[d.a]));
    const others = all.filter((d) => !own.includes(d) && within.has(d.a));
    const strip = p.rooms[used.a];
    if (own.includes(used) && strip.kind === 'corridor') {
      let past: PRoom | undefined;
      for (let t = 0.5; t <= 3 && !past; t += 0.25) { const r = p.rooms[p.roomAt(used.at[0] + used.n[0] * t, used.at[1] + used.n[1] * t)]; if (r && r !== strip) past = r; }
      if (past && roomy(past) && within.has(past.i) && strip.doors.some((d) => d.b >= 0 && across(d, strip.i) === past.i)) { arrivals.delete(used); through.set(used, past.i); continue; }
    }
    const to = intoGarage(e, within);
    if (!to && !others.length) continue;
    for (const d of own) drop(d);
    for (const d of mine) if (!own.includes(d)) bound.set(d, serves(d).filter((o) => !sameDoor(o, e)));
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
