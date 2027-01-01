
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { edgeDist, inPoly, nearestEdge } from '../geom.ts';
import { backThrough, gap, levelOf, roomIn, type HeroHop, type HeroLevel, type HeroSpec, type Place } from '../hero-spec.ts';
import { fittingOf } from '../hero-site.ts';
import { type Handover, type Ride } from '../int-interiors/way-down.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { floorLabel, isBackstage, type PLink, type Plan } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { fillOf, genLevel } from '../sc-fill/spec.ts';
import { rideFill } from '../sc-fill/travel.ts';
import { fittedOf, fitNow, isHeld, liftOn } from './beside-plan.ts';
import { floorStop } from './stack-label.ts';
import { liftMayLand } from './stair-off.ts';
import { coredOf } from './staircore-plan.ts';
import { inCore } from './staircore-spec.ts';
import { byWell, offWells } from './walkstair-plan.ts';

const SAME = 5;
const TWIN = 8;
const LIFT_HALL = 6;
const FAR = 4;
const NEARER = 2;
const HALL = 2.5;
const SEARCH = 60;

const alike = (k: string) => (k === 'elevator' ? 'elevator' : 'stairs');
const wet = (k: Kind) => k === 'restroom' || k === 'bathroom';
const cost = (k: Kind) => (isCirculation(k) || k === 'stairs' || k === 'lounge' ? 0 : wet(k) ? 5 : isBackstage(k) ? 3 : 2);

export function sameShaft(P: Plan, ride: Ride): PLink | undefined {
  const at = alike(ride.kind) === 'elevator' ? liftOn(P.floor, ride.at) : ride.at, q = P.frame.toLocal(...at);
  let best: PLink | undefined, d = SAME;
  for (const k of P.links) {
    const e = gap(k.at, q);
    if (alike(k.kind) === alike(ride.kind) && e < d) { d = e; best = k; }
  }
  if (best || ride.kind !== 'elevator') return best;
  d = TWIN;
  for (const k of P.links) {
    const e = Math.min(gap(k.at, q), gap(k.spot, q));
    if (k.kind === 'elevator' && e < d) { d = e; best = k; }
  }
  return best;
}

export function shaftEnd(P: Plan, ride: Ride): XZ | null {
  const q = P.frame.toLocal(...ride.at), m = fittedOf(P.floor);
  const ok = (k: number) => {
    if (!P.free(k) || !P.reach[k]) return false;
    const r = P.rooms[P.cellRoom[k]];
    if (!r || r.kind === 'reserved' || r.kind === 'elevator') return false;
    const s = P.pt(k);
    if (byWell(P, s[0], s[1])) return false;
    if (!m) return true;
    const w = P.frame.toWorld(...s);
    return !isHeld(m, w[0], w[1]);
  };
  const k = P.nearest(q[0], q[1], SEARCH, ok);
  if (k < 0) return null;
  const first = P.pt(k), d = gap(first, q);
  if (ride.kind === 'elevator') {
    const c = P.nearest(q[0], q[1], d + LIFT_HALL, (n) => ok(n) && P.roomy(n, 0.3) && cost(P.rooms[P.cellRoom[n]].kind) === 0);
    if (c >= 0) return offWells(P, P.pt(c));
  }
  let best = first, low = d + cost(P.rooms[P.cellRoom[k]].kind) + (P.roomy(k, 0.3) ? 0 : 1);
  for (const most of [0, 2, 3, 5]) {
    const c = P.nearest(q[0], q[1], d + HALL, (n) => ok(n) && P.roomy(n, 0.3) && cost(P.rooms[P.cellRoom[n]].kind) <= most);
    if (c < 0) continue;
    const s = P.pt(c), v = gap(s, q) + cost(P.rooms[P.cellRoom[c]].kind);
    if (v < low && gap(s, q) <= d + HALL) { low = v; best = s; }
  }
  return offWells(P, best);
}

interface Hosted { spec: HeroSpec; broken: boolean }
const leavable = (s: HeroSpec, l: HeroLevel) => !s.exits.length || s.exits.some((x) => x.at.level === l.level)
  || s.hops.some((k) => k.at.level === l.level) || s.stairs.some((k) => k.at.level === l.level || k.to.level === l.level);

function authoredEnd(spec: HeroSpec, l: HeroLevel, at: XZ): Place | null {
  let best: Place | null = null, low = Infinity;
  for (const r of l.rooms) {
    const k = normKind(r.room.kind, spec.layout.kind), P = r.room.polygon;
    if (/stair|void|elevator/.test(`${r.room.kind} ${k}`) || k === 'reserved') continue;
    const off = inPoly(P, ...at) ? 0 : edgeDist(P, ...at);
    if (off + cost(k) >= low) continue;
    const e = nearestEdge(P, ...at), ux = (e.x - at[0]) / (off || 1), uz = (e.z - at[1]) / (off || 1);
    const tries: XZ[] = off ? [1, 0.7, 1.5].map((t) => [e.x + ux * t, e.z + uz * t]) : [at];
    const q = tries.find((s) => roomIn(l, s[0], s[1], r.spot.y) === r && edgeDist(P, ...s) >= 0.4 && !spec.stairs.some((w) => w.well && inPoly(w.well, ...s))) ?? r.spot.at;
    const v = gap(q, at) + cost(k);
    if (v < low) { low = v; best = { at: q, y: r.spot.y, yaw: off ? Math.atan2(-ux, -uz) : r.spot.yaw, level: l.level }; }
  }
  return best;
}

export function generatedOff(f: InteriorFloor, at: XZ) {
  let d = Infinity;
  for (const r of f.rooms) {
    if (!r.polygon?.[0]?.length || r.kind === 'void' || r.kind === 'reserved') continue;
    if (inPoly(r.polygon, ...at)) return 0;
    d = Math.min(d, edgeDist(r.polygon, ...at));
  }
  return d;
}

const linked = (L: InteriorLayout, f: InteriorFloor, ride: Ride) => {
  const i = L.floors.indexOf(f), at = alike(ride.kind) === 'elevator' ? liftOn(f, ride.at) : ride.at;
  return [...(f.links ?? []), ...(L.floors[i - 1]?.links ?? [])].some((k) => k?.at && alike(k.kind) === alike(ride.kind) && gap(k.at, at) < SAME);
};

export function nearerEnd<H extends Hosted>(end: Handover<H> | null, hosts: readonly H[], L: InteriorLayout, f: InteriorFloor, ride: Ride): Handover<H> | null {
  if (end) return end;
  fitNow(f);
  if (!fittedOf(f) || linked(L, f, ride)) return null;
  const d = generatedOff(f, ride.at);
  if (d <= FAR) return null;
  let best: Handover<H> | null = null, low = d - NEARER;
  for (const h of hosts) {
    const l = levelOf(h.spec, f.level);
    if (h.broken || !h.spec.partial || !l || fittingOf(h.spec)?.only || fillOf(h.spec) || !leavable(h.spec, l)) continue;
    if (coredOf(f)?.doors.length && !inCore(h.spec, ride.at)) continue;
    const to = authoredEnd(h.spec, l, ride.at);
    if (to && ride.kind === 'elevator' && !liftMayLand(h.spec, to.level, to.at)) continue;
    if (to && gap(to.at, ride.at) < low) { low = gap(to.at, ride.at); best = { h, to }; }
  }
  return best;
}

export function nearStops<T extends { level: number; at: XZ; own?: Place; hop?: HeroHop; end?: boolean }>(L: InteriorLayout, from: { level: number; at: XZ }, stops: T[]): T[] {
  const far = (s: T) => {
    if (s.level === from.level || s.own || s.hop || s.end) return false;
    const f = nearestFloor(L, s.level);
    fitNow(f);
    return !!fittedOf(f) && !linked(L, f, { kind: 'elevator', at: s.at }) && generatedOff(f, s.at) > FAR;
  };
  const kept = stops.filter((s) => !far(s));
  return kept.length > 1 ? kept : stops;
}

const goesOn = (L: InteriorLayout, f: InteriorFloor, ride: Ride) => {
  const m = fittedOf(f);
  return linked(L, f, ride) && (!m || !isHeld(m, ride.at[0], ride.at[1]));
};

export function ownEnd(spec: HeroSpec, f: InteriorFloor, from: number, ride: Ride): Place | null {
  const fill = fillOf(spec);
  if (!fill || spec.id.startsWith('int_sc_')) return null;
  let best: Place | null = null, low = SAME + 3;
  for (const k of spec.hops) {
    if (!k.leave || k.kind === 'door' || alike(k.kind) !== alike(ride.kind) || genLevel(fill, k.at.level) !== f.level || k.to.level !== from) continue;
    const d = Math.min(gap(k.at.at, ride.at), gap(k.to.at, ride.at));
    if (d < low) { low = d; best = backThrough(k); }
  }
  if (best) return best;
  const off = generatedOff(f, ride.at);
  if (off <= FAR) return null;
  low = off - NEARER;
  for (const l of spec.levels) {
    if (genLevel(fill, l.level) !== f.level || !leavable(spec, l)) continue;
    const to = authoredEnd(spec, l, ride.at);
    if (to && ride.kind === 'elevator' && !liftMayLand(spec, to.level, to.at)) continue;
    if (to && gap(to.at, ride.at) < low) { low = gap(to.at, ride.at); best = to; }
  }
  return best;
}

interface Ready { b: { id: string }; L: InteriorLayout; units: { level: number }[] }
interface Live { plan: Plan; y: number; off: (() => void)[]; R: Ready }
interface Spot { at: XZ; y: number; yaw: number }
interface Trip { at?: XZ; yaw?: number; link?: Ride }
interface Service {
  heroes?: { of(id: string): readonly Hosted[]; host(id: string, k?: HeroHop): Hosted | null };
  live: Live | null; hero?: Hosted | null;
  homesIn?: Map<string, unknown>;
  travel?(level: number, o: Trip): Promise<void>;
  arrive?(l: Live, s: Spot): Promise<void>;
  spot?(l: Live, p: XZ, yaw: number): Spot;
  outlook?(P: Plan, p: XZ): number;
  wire?(l: Live): void;
  free(): boolean;
  go(fn: () => Promise<unknown>, sound?: string): void;
  enterHero(h: Hosted, o: object, via: Place): Promise<boolean>;
  serial<T>(fn: () => Promise<T>): Promise<T>;
}
interface Back { kind: string; at: XZ; shaft: XZ; level: number }
const backs = new WeakMap<InteriorFloor, Back[]>();

export function hostShaftEnds(ctx: Ctx, svc: object) {
  const I = svc as Service;
  if (!I.travel || !I.arrive || !I.spot || !I.wire || !I.heroes || !ctx.interactions) return;
  const travel = I.travel.bind(I), arrive = I.arrive.bind(I), wire = I.wire.bind(I), offered = new WeakMap<Live, Set<Back>>();
  const ours = (R: Ready) => !R.units.length && !I.homesIn?.has(R.b.id) && I.heroes!.of(R.b.id).some((h) => !h.broken && !h.spec.id.startsWith('int_sc_') && (h.spec.partial || !!fillOf(h.spec)));

  const offer = (l: Live, b: Back) => {
    const had = offered.get(l) ?? new Set<Back>();
    offered.set(l, had);
    if (had.has(b)) return;
    had.add(b);
    const f = l.plan.floor, to = nearestFloor(l.R.L, b.level), h = I.heroes!.host(l.R.b.id), lift = b.kind === 'elevator';
    const name = h ? floorStop(h.spec, to.level, floorLabel(to)) : floorLabel(to);
    const label = `Take ${lift ? 'elevator' : b.kind === 'ramp' ? 'ramp' : 'stairs'} ${to.level > f.level ? 'up' : 'down'} to ${name}`;
    l.off.push(ctx.interactions.add({
      label, at: { x: b.at[0], y: l.y, z: b.at[1] }, radius: 2, priority: 1, enabled: () => I.live === l && I.free(),
      run: () => I.go(() => I.serial(() => (I.live === l ? I.travel!(to.level, { link: { kind: b.kind, at: b.shaft } }) : Promise.resolve())), lift ? 'elevator_ding' : 'door_metal'),
    }));
  };
  I.wire = (l) => { wire(l); for (const b of backs.get(l.plan.floor) ?? []) offer(l, b); };

  let trip: { prev: Live; ride: Ride; back?: Back } | null = null;
  I.arrive = async (l, s) => {
    if (!trip || l === trip.prev || l.R !== trip.prev.R) return arrive(l, s);
    const { prev, ride } = trip, P = l.plan;
    if (sameShaft(P, ride)) return arrive(l, s);
    const at = shaftEnd(P, ride);
    if (!at) return arrive(l, s);
    const w = P.frame.toWorld(...at), list = backs.get(P.floor) ?? [];
    backs.set(P.floor, list);
    let b = list.find((q) => q.level === prev.plan.floor.level && alike(q.kind) === alike(ride.kind) && gap(q.shaft, ride.at) < SAME);
    if (!b) list.push((b = { kind: ride.kind, at: w, shaft: ride.at, level: prev.plan.floor.level }));
    trip.back = b;
    return arrive(l, I.spot!(l, at, I.outlook?.(P, at) ?? 0));
  };
  I.travel = async (level, o) => {
    const prev = I.live, ride = o.link;
    if (!prev || I.hero || !ride || !ours(prev.R)) return travel(level, o);
    const f = nearestFloor(prev.R.L, level);
    if (f === prev.plan.floor) return travel(level, o);
    fitNow(f);
    if (!fittedOf(f) && !fittedOf(prev.plan.floor)) return travel(level, o);
    if (!goesOn(prev.R.L, f, ride)) for (const h of I.heroes!.of(prev.R.b.id)) {
      const to = h.broken ? null : ownEnd(h.spec, f, prev.plan.floor.level, ride);
      if (!to) continue;
      let end = to;
      await rideFill(prev, level, { kind: ride.kind as PLink['kind'], at: ride.at }, async (_, q) => { if (gap(q.at, ride.at) < gap(end.at, ride.at)) end = q; return true; }, async () => {});
      if (await I.enterHero(h, {}, end)) return;
    }
    const was = trip, mine: NonNullable<typeof trip> = (trip = { prev, ride });
    try { await travel(level, o); } finally { trip = was; }
    if (mine.back && I.live && I.live !== prev) offer(I.live, mine.back);
  };
}
