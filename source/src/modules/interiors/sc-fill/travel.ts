
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { FloorSurvey, InteriorFloor, InteriorLayout, Spot } from '../api.ts';
import { faceBeside } from '../climb/beside-plan.ts';
import { standOf, walkLanding, wellFor } from '../climb/walkstair-plan.ts';
import { isWalking } from '../climb/walkstair-spec.ts';
import { stairOpens } from '../climb/genstair-build.ts';
import { land } from '../fix/onward-arrive.ts';
import { backSpot } from '../fix/onward-back.ts';
import { aside } from '../fix/onward-each.ts';
import { coreArrival, coreStand } from '../climb/staircore-plan.ts';
import { coreDoor } from '../climb/staircore-spec.ts';
import { liftClear, offStairs } from '../climb/stair-off.ts';
import { returnLabel } from '../gameplay/floor-travel.ts';
import { arrival, comeOff, linkPrompts } from '../gen/stairs.ts';
import { fittingOf } from '../hero-site.ts';
import { backThrough, gap, home, levelOf, type HeroHop, type HeroLevel, type HeroSpec, type Place } from '../hero-spec.ts';
import { noteBack } from '../hero-survey.ts';
import { floorLabel, type PLink, type Plan } from '../plan.ts';
import { askClosed } from './close.ts';
import { askDoors, backDoor, cameFrom, type Wanted } from './doors.ts';
import { signLeads } from './signed.ts';
import { askMore, isShaped, keptCore, keptLanding } from './keep.ts';
import { numberIn } from './names.ts';
import { markFloors } from './look.ts';
import { neighbours, once } from './once.ts';
import { fillOf, floorOf, genLevel, type Fill } from './spec.ts';

interface Hosted { spec: HeroSpec; broken: boolean }
export interface Reach { spec: HeroSpec; fill: Fill; open: Set<number>; ways: HeroHop[];   shared: boolean }
interface Site<H extends Hosted = Hosted> extends Reach { h: H;   visiting: boolean }
interface Live { plan: Plan; y: number; R: { L: InteriorLayout }; off: (() => void)[]; info: { survey?: FloorSurvey } }
interface Ride { kind: PLink['kind']; at: XZ }

const NEAR = 25;
const TWIN = 12;
const BESIDE = 5;

const sites = new WeakMap<InteriorLayout, Site>();
const repeats = new WeakMap<PLink, { up: boolean; down: boolean }>();
export const noteRepeats = (k: PLink, r: { up: boolean; down: boolean }) => { repeats.set(k, r); };

export function fillLayout(L: InteriorLayout, hosts: readonly Hosted[]) {
  const h = hosts.find((q) => !q.broken && fillOf(q.spec));
  if (!h || !L?.floors?.length) return;
  const fill = fillOf(h.spec)!, open = new Set(fill.floors.filter((n) => L.floors.some((f) => f.level === n)));
  const changes = new Map(fill.rooms.filter((c) => !c.close).map((c) => [c.id, c]));
  for (const f of L.floors) {
    if (!open.has(f.level)) continue;
    const name = fill.names.get(f.level);
    if (name) f.name = name;
    for (const r of f.rooms) {
      const c = changes.get(r.id);
      if (!c) continue;
      if (c.kind) { r.kind = c.kind; delete r.furnishingSet; delete r.furnishings; delete r.furniture; delete r.space; delete r.finish; delete r.floorMaterial; delete r.wallMaterial; delete r.wallColor; delete r.ceilingMaterial; }
      if (c.name) {
        r.name = c.name;
        const n = /^(\d{2,4}[A-Z]?)\b/.exec(c.name)?.[1] ?? numberIn(c.name);
        if (r.number && n) r.number = n;
      }
    }
  }
  const S: Site = { h, spec: h.spec, fill, open, ways: h.spec.hops.filter((k) => k.leave && open.has(k.to.level)), shared: !!fittingOf(h.spec)?.only, visiting: false };
  sites.set(L, S);
  markFloors(L, fill);
  askClosed(L, open, new Set(fill.rooms.filter((c) => c.close).map((c) => c.id)), S.ways.map((k) => ({ level: k.to.level, at: k.to.at, kind: k.kind })));
  if (fill.more) askMore(L, h.spec.id, fill.more, S.ways, (k) => climbs(S.spec, k));
  askDoors(L, (P) => {
    if (!open.has(P.floor.level) || isShaped(P)) return [];
    const out: Wanted[] = [];
    for (const k of S.ways) {
      if (k.to.level !== P.floor.level || wellFor(P.floor, k) || coreDoor(k) || coreFor(P, k, S.spec)) continue;
      const a = landAt(P, L, k, S.spec);
      if (!a) continue;
      const src: XZ = climbs(S.spec, k) ? a.at : P.frame.toLocal(k.at.at[0], k.at.at[1]);
      out.push({ key: k, at: aside(P, a.at, out.map((o) => o.at), k.label), from: cameFrom(a.at, src, k.to.yaw - P.frame.angle), kind: k.kind });
    }
    return out;
  });
}

export function renumbered<T>(hosts: readonly Hosted[], fit: () => T): T {
  const undo: (() => void)[] = [];
  for (const { spec } of hosts) {
    const fill = fillOf(spec);
    if (!fill) continue;
    const partial = spec.partial;
    spec.partial = true;
    undo.push(() => { spec.partial = partial; });
    if (!fill.levels.size) continue;
    const levels = spec.levels, at = spec.hops.map((k) => k.at);
    spec.levels = levels.map((l) => ({ ...l, level: genLevel(fill, l.level) }));
    for (const k of spec.hops) k.at = { ...k.at, level: genLevel(fill, k.at.level) };
    undo.push(() => { spec.levels = levels; spec.hops.forEach((k, i) => { k.at = at[i]; }); });
  }
  try { return fit(); } finally { for (const u of undo) u(); }
}

const siteOf = (L: InteriorLayout) => { const s = sites.get(L); return s && !s.h.broken ? s : undefined; };

const on = (L: InteriorLayout, level: number) => { const s = siteOf(L); return s && (!s.shared || (s.visiting && s.open.has(level))) ? s : undefined; };

export function fillAhead(L: InteriorLayout, k: HeroHop | undefined, f: InteriorFloor): InteriorFloor {
  const s = k && siteOf(L);
  if (!s || !s.open.size || s.open.has(f.level) || !s.spec.hops.includes(k!)) return f;
  return L.floors.filter((q) => s.open.has(q.level)).reduce((a, q) => (Math.abs(q.level - f.level) < Math.abs(a.level - f.level) ? q : a));
}
export function fillFloor(L: InteriorLayout, k: HeroHop | undefined, f: InteriorFloor): InteriorFloor {
  const site = siteOf(L);
  if (site) site.visiting = !!k && site.spec.hops.includes(k);
  return fillAhead(L, k, f);
}
export const fillOpens = (L: InteriorLayout, level: number) => { const s = siteOf(L); return !s || (s.shared && !s.visiting) || s.open.has(level); };
export const usualRides = (L: InteriorLayout, from: number) => !on(L, from);

const climbs = (spec: HeroSpec, k: HeroHop) => k.kind !== 'door' && k.to.level !== floorOf(spec, k.at.level);
const alike = (a: string, b: string) => (a === 'elevator') === (b === 'elevator');

export function coreFor(P: Plan, k: HeroHop, spec: HeroSpec): PLink | undefined {
  if (!climbs(spec, k) || wellFor(P.floor, k)) return undefined;
  if (isShaped(P)) return keptCore(P, k);
  const at = P.frame.toLocal(k.to.at[0], k.to.at[1]);
  return P.links.filter((l) => l.room >= 0 && alike(l.kind, k.kind) && gap(l.at, at) < NEAR).sort((a, b) => gap(a.at, at) - gap(b.at, at))[0];
}

export function fillLanding(l: { plan: Plan; y: number; R: { L: InteriorLayout } }, k: HeroHop | undefined): Spot | undefined {
  const s = k && siteOf(l.R.L);
  if (!s || !s.spec.hops.includes(k!)) return undefined;
  const walked = coreArrival(l, k) ?? walkLanding(l, k);
  if (walked) return walked;
  const P = l.plan, c = coreFor(P, k!, s.spec), spot = (a: { at: XZ; yaw: number }): Spot => ({ at: P.frame.toWorld(a.at[0], a.at[1]), y: l.y, yaw: a.yaw + P.frame.angle });
  if (c) return spot(comeOff(P, c));
  try {
    const d = keptLanding(P, k!) ?? backDoor(P, k!);
    if (d) return spot({ at: d.at, yaw: outlook(P, d.at, d.yaw) });
    const a = landAt(P, l.R.L, k!, s.spec);
    return a ? faceBeside(P, spot(a)) : undefined;
  } catch (err) { console.warn('[interiors] fill arrival', err); return undefined; }
}
const landAt = (P: Plan, L: InteriorLayout, k: HeroHop, spec: HeroSpec) => land(P, L, { ...k, label: '', at: { ...k.at, level: floorOf(spec, k.at.level) } });
function outlook(P: Plan, at: XZ, yaw: number) {
  const view = (a: number) => { const [fx, fz] = yawForward(a); let d = 0.4; for (; d < 12; d += 0.4) { const c = P.grid.idx(at[0] + fx * d, at[1] + fz * d); if (c < 0 || P.cellRoom[c] < 0 || P.block[c] === 1) break; } return d; };
  let best = yaw, top = view(yaw);
  if (top >= 3) return yaw;
  for (let i = 1; i < 12; i++) { const t = (i * Math.PI) / 6, v = view(yaw + t) - 1.5 * (1 - Math.cos(t)); if (v > top) { top = v; best = yaw + t; } }
  return best;
}

export type Stop = { level: number; back?: Place; label: string };
type By = { kind: string; at: XZ };
type Walked = (k: HeroHop) => boolean;
const never: Walked = () => false;

function walkedTo({ spec, fill, ways }: Reach, from: number, level: number, ride: By, walked: Walked) {
  if (ride.kind === 'elevator') return false;
  const twin = ways.filter((k) => k.to.level === from && genLevel(fill, k.at.level) === level && climbs(spec, k) && k.kind !== 'elevator');
  return twin.some(walked) && twin.every(walked);
}

export function stopAt(R: Reach, from: number, level: number, ride: By, walked: Walked = isWalking): Place | null {
  const { spec, fill, open, ways } = R;
  const held: HeroLevel[] = spec.levels.filter((l) => genLevel(fill, l.level) === level);
  if (!held.length || (open.has(level) && walkedTo(R, from, level, ride, walked))) return null;
  const there = (n: number) => genLevel(fill, n) === level;
  const lift = ride.kind === 'elevator' && !spec.id.startsWith('int_sc_'), lands = (p: Place) => !lift || liftClear(spec, p.level, p.at);
  const off = (k: HeroHop) => Math.min(gap(k.at.at, ride.at), gap(k.to.at, ride.at)) + (alike(k.kind, ride.kind) ? 0 : 8);
  const mine = ways.filter((k) => there(k.at.level) && climbs(spec, k) && !(ride.kind !== 'elevator' && k.to.level === from && walked(k)) && lands(backThrough(k)))
    .sort((a, b) => +(b.to.level === from) - +(a.to.level === from) || off(a) - off(b));
  const way = mine.find((k) => off(k) < (k.to.level === from ? NEAR : TWIN));
  if (way) return backThrough(way);
  const cost = (e: { p: Place; kind: string }) => gap(e.p.at, ride.at) + (alike(e.kind, ride.kind) ? 0 : 8);
  const ends = [...spec.hops.filter((k) => !k.leave && there(k.at.level) && k.to.level !== k.at.level).map((k) => ({ p: k.at, kind: k.kind as string })),
    ...spec.stairs.flatMap((s) => [s.at, s.to]).filter((p) => there(p.level)).map((p) => ({ p, kind: 'stairs' }))].filter((e) => lands(e.p)).sort((a, b) => cost(a) - cost(b));
  if (ends[0] && gap(ends[0].p.at, ride.at) < TWIN) return ends[0].p;
  if (open.has(level)) return null;
  if (lift) return (mine[0] && backThrough(mine[0])) ?? ends[0]?.p ?? offStairs(spec, held[0], ride.at) ?? home(spec, held[0], ride.at);
  return mine[0] ? backThrough(mine[0]) : ends[0]?.p ?? home(spec, held[0], ride.at);
}

export function stopsFrom(R: Reach, L: InteriorLayout, from: number, ride: By, walked: Walked = isWalking): Stop[] {
  const levels = [...new Set([...R.open, ...R.spec.levels.map((l) => genLevel(R.fill, l.level))])]
    .filter((n) => n !== from && (R.open.has(n) || !walkedTo(R, from, n, ride, walked))).sort((a, b) => a - b);
  return levels.map((level) => {
    const back = stopAt(R, from, level, ride, walked), f = L.floors.find((q) => q.level === level);
    return back ? { level, back, label: floorLabel(levelOf(R.spec, back.level)!.floor) } : { level, label: floorLabel(f ?? ({ level } as InteriorFloor)) };
  });
}

export function stairStops(stops: readonly Stop[], from: number, up: boolean, down: boolean) {
  const u = stops.find((s) => s.level > from), d = stops.findLast((s) => s.level < from);
  return { up: up || u?.back || (!d && !down) ? u : undefined, down: down || d?.back || (!u && !up) ? d : undefined };
}

export function aimFill(L: InteriorLayout, P: Plan) {
  const S = siteOf(L), from = P.floor.level;
  if (!S || S.shared || !S.open.has(from)) return;
  const to = new Map<PLink, { up?: string; down?: string }>();
  for (const l of P.links) {
    const stops = stopsFrom(S, L, from, { kind: l.kind, at: P.frame.toWorld(l.at[0], l.at[1]) }, never);
    const u = stops.find((s) => s.level > from), d = stops.findLast((s) => s.level < from);
    const s = l.kind === 'elevator' ? { up: u, down: d } : stairStops(stops, from, l.up, l.down);
    if (!s.up && !s.down) continue;
    l.up = !!s.up; l.down = !!s.down;
    to.set(l, { up: s.up?.label, down: s.down?.label });
  }
  signLeads(P, to, new Set(L.floors.map((f) => f.level).filter((n) => !S.open.has(n))));
}

export interface Travel<H> {
  add(q: Interaction): () => void;
  on(): boolean;
  menu?: (title: string, items: MenuItem[]) => void;
  ride(level: number, link: Ride): void;
  back(h: H, to: Place, sound: string): void;
  here: XZ;
  now?: () => XZ;
}

const sound = (kind: string) => (kind === 'elevator' ? 'elevator_ding' : 'door_metal');

export const governsFill = (l: Live) => !!on(l.R.L, l.plan.floor.level);

interface Home { way: HeroHop; to: Place; label: string }

const sides = <H extends Hosted>(T: Travel<H>) => ({ stairs: neighbours(T.now ?? (() => T.here), BESIDE), elevator: neighbours(T.now ?? (() => T.here), BESIDE) });

function wireFill<H extends Hosted>(S: Site<H>, l: Live, T: Travel<H>, homes: Map<PLink, Home>, beside = sides(T)) {
  const P = l.plan, from = P.floor.level, W = (p: XZ) => { const [x, z] = P.frame.toWorld(p[0], p[1]); return { x, y: l.y, z }; };
  const walks = S.ways.filter((k) => k.to.level === from && wellFor(P.floor, k));
  for (const k of P.links) {
    const link: Ride = { kind: k.kind, at: P.frame.toWorld(k.at[0], k.at[1]) }, home = homes.get(k);
    const go = (s: Stop) => () => (s.back ? T.back(S.h, s.back, sound(k.kind)) : T.ride(s.level, link));
    const one = once(T.add, T.now ?? (() => T.here), (to) => linkPrompts(P, k, l.y, to)), at = W(k.spot);
    const offer = (q: Interaction) => one(beside[k.kind === 'elevator' ? 'elevator' : 'stairs'](k, q));
    const back = (radius: number, action: Interaction['action']) => home && l.off.push(offer({ label: home.label, at, radius, priority: 1, action, enabled: T.on, run: () => T.back(S.h, home.to, sound(k.kind)) }));
    if (k.kind === 'elevator' && T.menu) {
      const stops = stopsFrom(S, l.R.L, from, link);
      if (!stops.length) continue;
      const items = [...stops.map((s) => ({ n: s.level, item: { label: s.label, run: go(s) } as MenuItem })), { n: from, item: { label: floorLabel(P.floor), detail: 'You are here', disabled: true, run: () => {} } as MenuItem }]
        .sort((a, b) => b.n - a.n).map((q) => q.item);
      l.off.push(offer({ label: 'Take elevator', at, radius: 2, priority: 1, enabled: T.on, run: () => T.menu!('Elevator', items) }));
      back(2, 'vehicle');
      continue;
    }
    back(1.9, 'interact');
    const toward = home ? floorOf(S.spec, home.way.at.level) : from, lone = (s: Stop) => !s.back && !S.ways.some((w) => w.to.level === s.level);
    const lay = (walked: Walked, enabled: () => boolean) => {
      const { up, down } = stairStops(stopsFrom(S, l.R.L, from, link, walked), from, k.up, k.down);
      const ways = ([['up', up], ['down', down]] as const).filter((w): w is readonly ['up' | 'down', Stop] => !!w[1]);
      const rest = home ? ways.filter(([, s]) => s.level !== toward).sort(([, p], [, q]) => +lone(q) - +lone(p) || +((p.level > from) === (toward > from)) - +((q.level > from) === (toward > from))).slice(0, 1) : ways;
      const left = rest.filter(([dir]) => !repeats.get(k)?.[dir]);
      left.forEach(([dir, s], i) => l.off.push(offer({ label: `Take ${k.kind} ${dir} to ${s.label}`, at, radius: 1.9, priority: 1, action: home || i ? 'vehicle' : 'interact', enabled: () => enabled() && (!!s.back || s.level !== l.R.L.floors[P.index + (dir === 'up' ? 1 : -1)]?.level || !stairOpens(P, k, dir === 'up')), run: go(s) })));
    };
    if (!walks.length || k.kind === 'elevator') { lay(never, T.on); continue; }
    const state = () => walks.reduce((m, q, i) => (isWalking(q) ? m | (1 << i) : m), 0);
    for (let m = 0; m < 1 << walks.length; m++) lay((q) => !!(m & (1 << walks.indexOf(q))) && walks.includes(q), () => T.on() && state() === m);
  }
}

export function fillStair(L: InteriorLayout, from: number, level: number, link: By): string | null {
  const S = on(L, from);
  if (!S) return null;
  const stops = stopsFrom(S, L, from, link), s = level > from ? stops.find((q) => q.level >= level) : stops.findLast((q) => q.level <= level);
  if (!s) return `closed: fill opens no floor ${level} from this stair`;
  if (s.back) return `authored: this stair leads into the authored interior on floor ${s.level} and has no walkable link`;
  return s.level === level ? '' : `closed: fill keeps generated floor ${level} closed`;
}

export function fillStairs(P: Plan, L: InteriorLayout, k: PLink) {
  const from = P.floor.level, S = on(L, from);
  if (!S) return null;
  return stairStops(stopsFrom(S, L, from, { kind: k.kind, at: P.frame.toWorld(k.at[0], k.at[1]) }), from, k.up, k.down);
}

export async function rideFill<H extends Hosted>(prev: { plan: Plan; R: { L: InteriorLayout } }, level: number, link: Ride | undefined, enter: (h: NoInfer<H>, to: Place) => Promise<boolean>, ride: (level: number) => Promise<unknown>): Promise<boolean> {
  const from = prev.plan.floor.level, S = on(prev.R.L, from) as Site<H> | undefined;
  if (!S || !link) return false;
  const stops = stopsFrom(S, prev.R.L, from, link);
  const s = level > from ? stops.find((q) => q.level >= level) : stops.findLast((q) => q.level <= level);
  if (!s) return true;
  if (s.back) { await enter(S.h, s.back); return true; }
  if (s.level === level) return false;
  await ride(s.level);
  return true;
}

export function fillReturns<H extends Hosted>(l: Live, landed: HeroHop | undefined, T: Travel<H>, entry?: Parameters<typeof returnLabel>[1]): boolean {
  const S = on(l.R.L, l.plan.floor.level) as Site<H> | undefined;
  if (!S) return false;
  const P = l.plan, level = P.floor.level, spots: XZ[] = [], wells: XZ[] = [];
  const note = (at: XZ, label: string, to: Place) => noteBack(l.info.survey, S.h as never, { at, radius: 2.3, label, to });
  const beside = sides(T);
  const offer = (k: HeroHop, at: XZ, well = false) => {
    if (!well && !coreDoor(k) && spots.some((o) => gap(o, at) < 3)) at = P.frame.toWorld(...aside(P, P.frame.toLocal(...at), spots.map((o) => P.frame.toLocal(...o)), k.label));
    (well ? wells : spots).push(at);
    const to = backThrough(k), label = returnLabel(S.h.spec, entry, k, to, level);
    note(at, label, to);
    l.off.push(T.add(beside[k.kind === 'elevator' ? 'elevator' : 'stairs'](k, { label, at: { x: at[0], y: l.y, z: at[1] }, radius: 2.3, priority: 1, enabled: () => T.on() && !isWalking(k), run: () => T.back(S.h, to, sound(k.kind)) })));
  };
  const homes = new Map<PLink, Home>(), backs: { at: XZ; label: string; c: number; to: Place }[] = [];
  const again = (label: string, at: XZ, c: number, to: Place) => backs.some((b) => b.label === label && gap(b.at, at) < BESIDE && b.to.level === to.level && gap(b.to.at, to.at) < BESIDE && !!P.flood([b.c])[c]);
  const mine = S.ways.filter((k) => k.to.level === level).sort((a, b) => +!!coreDoor(b) - +!!coreDoor(a) || +(b === landed) - +(a === landed));
  for (const k of mine) {
    const core = coreStand(P, k);
    if (core) {
      const at = P.frame.toWorld(...core), to = backThrough(k);
      backs.push({ at, label: returnLabel(S.h.spec, entry, k, to, level), c: P.grid.idx(core[0], core[1]), to });
      offer(k, at, !!wellFor(P.floor, k)); continue;
    }
    const w = wellFor(P.floor, k);
    if (w) { offer(k, standOf(w), true); continue; }
    const c = coreFor(P, k, S.spec), ride = c && { kind: c.kind, at: P.frame.toWorld(c.at[0], c.at[1]) };
    const stop = ride && stopsFrom(S, l.R.L, level, ride, never).find((s) => s.level === genLevel(S.fill, k.at.level));
    if (c && stop?.back) {
      if (homes.has(c)) continue;
      const a = arrival(P, c).at, to = backThrough(k), label = returnLabel(S.h.spec, entry, k, to, level), stand = P.frame.toWorld(a[0], a[1]);
      const cell = P.grid.idx(a[0], a[1]);
      if (again(label, stand, cell, to)) continue;
      backs.push({ at: stand, label, c: cell, to });
      homes.set(c, { way: k, to, label });
      note(P.frame.toWorld(a[0], a[1]), label, to);
      continue;
    }
    const d = keptLanding(P, k) ?? backDoor(P, k), q = P.frame.toLocal(k.to.at[0], k.to.at[1]), s = d?.at ?? (k === landed ? undefined : P.spotAt(q[0], q[1], 40));
    const at = s ? P.frame.toWorld(s[0], s[1]) : k === landed ? T.here : undefined;
    if (!at) continue;
    const to = backThrough(k), label = returnLabel(S.h.spec, entry, k, to, level);
    const q2 = P.frame.toLocal(at[0], at[1]), cell = P.grid.idx(q2[0], q2[1]);
    if (again(label, at, cell, to)) continue;
    backs.push({ at, label, c: cell, to });
    offer(k, at);
  }
  wireFill(S, l, T, homes, beside);
  if (!homes.size && !spots.length && !wells.length && S.ways[0]) {
    const k = S.ways[0], q = P.frame.toLocal(k.to.at[0], k.to.at[1]);
    const s = backSpot(P, k, P.links[0]?.spot ?? P.spotAt(q[0], q[1], 60) ?? P.pt(Math.max(0, P.root)), false);
    if (s) offer(k, P.frame.toWorld(s[0], s[1]));
  }
  return true;
}
