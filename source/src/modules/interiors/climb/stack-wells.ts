
import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { stairRect, type Stair } from '../furnish.ts';
import { edgeDist, inPoly, rCenter, rectOf } from '../geom.ts';
import { gap, levelOf, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { offStair } from '../hero-stairs.ts';
import { handover } from '../int-interiors/way-down.ts';
import { normKind } from '../kinds.ts';
import type { PLink, Plan } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { seatCapStairs } from './staircore-keep.ts';
import { aroundFit, fitNow, fittedOf, isHeld, keepLiftsOn, lateLifts as late, liftOn, shaftOf, ownLiftsOn, inStack, stackWaits } from './beside-plan.ts';
import { droppedUp, inCored } from './staircore-plan.ts';
import { offWells, onWalk, wellFor, wellsOn } from './walkstair-plan.ts';

type Link = NonNullable<InteriorFloor['links']>[number];
interface Hosted { spec: HeroSpec; broken: boolean }
interface Service {
  heroes?: { of(id: string): readonly Hosted[]; inward?(k: HeroHop): unknown };
  stage?(R: Ready, f: InteriorFloor, ...rest: unknown[]): Promise<{ plan: Plan; stairs?: Stair[] }>;
  homesIn?: Map<string, unknown>;
}
interface Ready { b: { id: string }; L: InteriorLayout; units: readonly unknown[] }

const SHAFT = 2.5;
const TWIN = 8;
const OWN = 8;
const ASTRAY = 6;

const recorded = new WeakMap<InteriorFloor, Link[]>();
const restored = new WeakSet<Link>();
const twins = new WeakMap<Plan, Map<HeroHop, XZ>>();

const coreOf = (r: InteriorRoom | undefined, host: string) => { const k = r && normKind(r.kind, host); return k === 'stairs' || k === 'elevator' ? k : null; };
const alike = (k: string) => (k === 'elevator' ? 'elevator' : 'stairs');
const coreAt = (L: InteriorLayout, f: InteriorFloor, at: XZ, kind: string) => {
  const m = fittedOf(f);
  if (m && isHeld(m, at[0], at[1])) return undefined;
  return f.rooms.find((r) => coreOf(r, L.kind ?? '') === alike(kind) && r.polygon?.[0]?.length && inPoly(r.polygon, at[0], at[1]));
};

export function noteLinks(L: InteriorLayout) {
  for (const f of L.floors) if (!recorded.has(f)) recorded.set(f, (f.links ?? []).slice());
  L.floors.forEach((f, i) => {
    if (shafts.has(f)) return;
    const was = [...recordedLinks(f), ...(L.floors[i - 1] ? recordedLinks(L.floors[i - 1]) : [])].filter((k) => k?.kind === 'elevator' && k.at);
    shafts.set(f, was.filter((k) => f.rooms.some((r) => coreOf(r, L.kind ?? '') === 'elevator' && r.polygon?.[0]?.length && inPoly(r.polygon, k.at[0], k.at[1]))).map((k) => k.at));
  });
}

export const isRecorded = (f: InteriorFloor) => recorded.has(f);
export const recordedLinks = (f: InteriorFloor): readonly Link[] => recorded.get(f) ?? [];
const shafts = new WeakMap<InteriorFloor, XZ[]>();
export const hadShaft = (f: InteriorFloor, at: XZ, reach = SHAFT) => (shafts.get(f) ?? []).some((q) => gap(q, at) < reach);

export function ownCore(spec: HeroSpec, level: number, at: XZ, kind: string): boolean {
  const l = levelOf(spec, level);
  if (!l) return false;
  if (l.rooms.some((r) => coreOf(r.room, spec.layout.kind ?? '') === alike(kind) && (inPoly(r.room.polygon, at[0], at[1]) || edgeDist(r.room.polygon, at[0], at[1]) < 2))) return true;
  if (spec.hops.some((k) => k.kind !== 'door' && alike(k.kind) === alike(kind) && k.at.level === level && k.to.level !== level && Math.min(gap(k.at.at, at), k.leave ? gap(k.to.at, at) : Infinity) < OWN)) return true;
  return alike(kind) === 'stairs' && spec.stairs.some((k) => (k.at.level === level || k.to.level === level) && offStair(spec, k, at[0], at[1]) < 2);
}

const walked = (f: InteriorFloor, at: XZ) => wellsOn(f).some((w) => gap(w.at, at) < TWIN || inPoly([w.well], at[0], at[1]) || edgeDist([w.well], at[0], at[1]) < TWIN);

const heldAt = (spec: HeroSpec, level: number, at: XZ) => !!levelOf(spec, level)?.rooms.some((r) => inPoly(r.room.polygon, at[0], at[1]) || edgeDist(r.room.polygon, at[0], at[1]) < 2);

const replaced = (low: InteriorFloor, f: InteriorFloor, k: { kind: string; at: XZ }) => k.kind !== 'elevator' && (droppedUp(low, k.at) || inCored(f, k.at));

export const ownLift = (spec: HeroSpec, level: number, at: XZ) => !!levelOf(spec, level) && (spec.hops.some((k) => k.kind === 'elevator' && k.at.level === level && k.to.level !== level && Math.min(gap(k.at.at, at), k.leave ? gap(k.to.at, at) : Infinity) < OWN)
  || spec.hops.some((k) => k.kind === 'elevator' && !k.leave && k.to.level === level && gap(k.to.at, at) < OWN)
  || !!levelOf(spec, level)!.rooms.some((r) => coreOf(r.room, spec.layout.kind ?? '') === 'elevator' && (inPoly(r.room.polygon, at[0], at[1]) || edgeDist(r.room.polygon, at[0], at[1]) < 2)));

export const generatedCore = (L: InteriorLayout, f: InteriorFloor, at: XZ, kind: string) => (kind === 'elevator' && liftOn(f, at) !== at) || !!coreAt(L, f, at, kind);

export function rejoin(L: InteriorLayout, f: InteriorFloor, hosts: readonly Hosted[], lifts = false) {
  const i = L.floors.indexOf(f);
  if (i < 0) return;
  fitNow(f);
  for (const d of [1, -1]) {
    const n = L.floors[i + d];
    if (!n) continue;
    const low = d > 0 ? f : n, was = recorded.get(low) ?? [];
    const now = low.links ?? [], other = (k: Link) => now.some((q) => q?.at && alike(q.kind) === alike(k.kind) && gap(q.at, k.at) < SHAFT);
    const joins = was.filter((k) => {
      if (!k?.at || (lifts && k.kind !== 'elevator') || !coreAt(L, f, k.at, k.kind) || walked(f, k.at) || replaced(low, f, k)) return false;
      const ride = handover(hosts, L, f.level, n, { kind: k.kind, at: k.at });
      return !!ride && (heldAt(ride.h.spec, n.level, k.at) || ownCore(ride.h.spec, n.level, k.at, k.kind));
    });
    for (const r of f.rooms) {
      const kind = coreOf(r, L.kind ?? '');
      if (!kind || (lifts && kind !== 'elevator') || !r.polygon?.[0]?.length || now.some((k) => k?.at && inPoly(r.polygon, k.at[0], k.at[1])) || joins.some((k) => inPoly(r.polygon, k.at[0], k.at[1]))) continue;
      const at = rCenter(rectOf(r.polygon[0]));
      if (!coreAt(L, f, at, kind) || walked(f, at) || replaced(low, f, { kind, at })) continue;
      const ride = handover(hosts, L, f.level, n, { kind, at });
      if (!ride || !ownCore(ride.h.spec, n.level, at, kind)) continue;
      const k: Link = { kind, at, yaw: 0 };
      joins.push(k);
      was.push(k);
    }
    for (const k of joins) restored.add(k);
    const add = joins.filter((k) => !other(k));
    const keep = now.filter((k) => !restored.has(k) || (lifts && k.kind !== 'elevator') || generatedCore(L, f, k.at, k.kind) || (settled.has(L) && !!coreAt(L, n, k.at, k.kind) && !replaced(low, n, k)));
    if (add.length || keep.length !== now.length) low.links = [...keep, ...add];
  }
}

const told = (spec: HeroSpec, at: XZ) => spec.hops.some((k) => k.kind === 'elevator' && k.leave && Math.min(gap(k.at.at, at), gap(k.to.at, at)) < 15);
const stacks = new WeakMap<InteriorFloor, { L: InteriorLayout; hosts: readonly Hosted[] }>();
export function keepLifts(L: InteriorLayout, hosts: readonly Hosted[]) {
  for (let i = 0; i + 1 < L.floors.length; i++) {
    const f = L.floors[i], n = L.floors[i + 1];
    const lone = fittedOf(f)?.lone || fittedOf(n)?.lone;
    const was = (recorded.get(f) ?? []).filter((k) => k?.kind === 'elevator' && k.at && (lone || !hosts.some((h) => ownLift(h.spec, n.level, k.at) || ownLift(h.spec, f.level, k.at) || told(h.spec, k.at))));
    if (!was.length) continue;
    const now = f.links ?? [];
    const add = was.filter((k) => !now.some((q) => q?.kind === 'elevator' && q.at && gap(q.at, k.at) < SHAFT) && generatedCore(L, f, k.at, 'elevator') && generatedCore(L, n, k.at, 'elevator'));
    for (const k of add) late.add(k);
    if (add.length) f.links = [...now, ...add];
  }
}
export function holdLifts(L: InteriorLayout, hosts: readonly Hosted[]) {
  const free = (f: InteriorFloor | undefined) => (f ? recordedLinks(f) : []).filter((k) => k?.kind === 'elevator' && k.at).map((k) => k.at);
  L.floors.forEach((f, i) => {
    stacks.set(f, { L, hosts });
    ownLiftsOn(f, [...free(f), ...free(L.floors[i - 1])].filter((at) => hosts.some((h) => ownLift(h.spec, f.level, at))));
    keepLiftsOn(f, [...free(f), ...free(L.floors[i - 1])].filter((at) => !hosts.some((h) => ownLift(h.spec, f.level, at) || h.spec.hops.some((k) => k.kind === 'elevator' && k.leave && k.to.level === f.level && gap(k.to.at, at) < 15))));
  });
  keepLifts(L, hosts);
}
aroundFit((f) => {
  const s = stacks.get(f);
  if (!s) return;
  keepLifts(s.L, s.hosts);
}, (f) => {
  const s = stacks.get(f);
  if (!s) return;
  for (const g of [f, s.L.floors[s.L.floors.indexOf(f) - 1]]) if (g?.links?.some((k) => late.has(k))) g.links = g.links.filter((k) => !late.has(k));
});

export function stairTwin(P: Plan, L: InteriorLayout, k: HeroHop, hosts: readonly Hosted[]): PLink | undefined {
  if (!k.leave || k.kind !== 'stairs' || k.at.level === k.to.level || wellFor(P.floor, k)) return undefined;
  const i = L.floors.indexOf(P.floor), up = k.at.level > k.to.level, n = L.floors[i + (up ? 1 : -1)];
  if (!n || nearestFloor(L, k.at.level) !== n) return undefined;
  let best: PLink | undefined, d = TWIN;
  for (const l of P.links) {
    if (l.kind !== 'stairs' || !(up ? l.up : l.down)) continue;
    const at = P.frame.toWorld(...l.at), e = gap(at, k.to.at);
    if (e >= d || onWalk(P, l.at[0], l.at[1], 1)) continue;
    const ride = handover(hosts, L, k.to.level, n, { kind: 'stairs', at });
    if (ride) { d = e; best = l; }
  }
  return best;
}

export const twinSpot = (P: Plan, k: HeroHop) => twins.get(P)?.get(k);

export function joinTwins(P: Plan, L: InteriorLayout, hosts: readonly Hosted[], inward: (k: HeroHop) => boolean = () => false) {
  if (twins.has(P)) return;
  const out = new Map<HeroHop, XZ>();
  twins.set(P, out);
  for (const h of hosts) for (const k of h.broken ? [] : h.spec.hops) {
    if (k.to.level !== P.floor.level || inward(k)) continue;
    const l = stairTwin(P, L, k, hosts);
    if (!l) continue;
    const up = k.at.level > k.to.level;
    if (up) l.up = false; else l.down = false;
    out.set(k, P.frame.toWorld(...offWells(P, l.spot)));
    if (!l.up && !l.down) P.links = P.links.filter((q) => q !== l);
  }
}

export function dropStrays(P: Plan, L: InteriorLayout) {
  const i = L.floors.indexOf(P.floor), mine = [P.floor, L.floors[i - 1]].flatMap((f) => f?.links ?? []).filter((k) => restored.has(k));
  const stray = (l: PLink) => {
    const at = P.frame.toWorld(...l.at), spot = P.frame.toWorld(...l.spot);
    if (l.kind === 'elevator' && shaftOf(P.floor, at) !== at) return false;
    if (mine.some((k) => gap(k.at, at) < SHAFT)) return P.rooms[l.room]?.kind !== alike(l.kind) || gap(at, spot) > ASTRAY;
    return false;
  };
  if (mine.length) P.links = P.links.filter((l) => !stray(l));
}

export function dropFlights(P: Plan, stairs: Stair[], dropped: Set<PLink>) {
  if (!stairs.some((s) => dropped.has(s.link))) return stairs;
  for (const s of stairs) {
    if (!dropped.has(s.link)) continue;
    const i = s.link.room;
    P.grid.forRect(stairRect(s, 0.25), (k) => { if (P.cellRoom[k] === i) P.block[k] = 0; });
  }
  P.reach = P.flood(P.starts());
  return stairs.filter((s) => !dropped.has(s.link));
}

export function holdLiftsOf(svc: object, R: Ready) {
  const I = svc as Service, hosts = I.heroes?.of(R.b.id).filter((h) => !h.broken && h.spec.partial) ?? [];
  if (hosts.length && !R.units?.length && !I.homesIn?.has(R.b.id) && R.L?.floors?.some(isRecorded)) holdLifts(R.L, hosts);
}

let onBuilt: (f: InteriorFloor, at: XZ[]) => void = () => {};
export const whenBuilt = (g: typeof onBuilt) => { onBuilt = g; };

const settled = new WeakSet<InteriorLayout>();
const partHosts = (I: Service, R: Ready) => I.heroes!.of(R.b.id).filter((h) => !h.broken && h.spec.partial);
const rejoins = (I: Service, R: Ready, f: InteriorFloor) => !!I.heroes && !R.units?.length && !I.homesIn?.has(R.b.id) && recorded.has(f) && partHosts(I, R).length > 0;

export function settleWells(svc: object, R: Ready) {
  const I = svc as Service;
  if (settled.has(R.L)) return;
  settled.add(R.L);
  const g = R.L.floors.findIndex((f) => !f.basement), order = R.L.floors.map((f, i) => ({ f, i })).sort((a, b) => Math.abs(a.i - g) - Math.abs(b.i - g) || b.i - a.i).map((q) => q.f);
  for (const f of order) fitNow(f);
  holdLiftsOf(svc, R);
  const links = () => JSON.stringify(R.L.floors.map((f) => f.links ?? []));
  for (let n = 0; n < 3; n++) {
    const was = links();
    rejoinAll(svc, R);
    if (links() === was) break;
  }
}

export function stackArrivals(L: InteriorLayout, f: InteriorFloor, hosts: readonly Hosted[]): XZ[] | null {
  if (!inStack(f)) return null;
  const i = L.floors.indexOf(f), rides = [...(f.links ?? []), ...(L.floors[i - 1]?.links ?? [])].filter((k) => k?.at).map((k) => k.at);
  return [...hosts.flatMap((h) => h.spec.hops.filter((k) => k.leave && nearestFloor(L, k.to.level) === f).map((k) => k.to.at)), ...rides];
}

export function rejoinAll(svc: object, R: Ready) {
  const I = svc as Service;
  for (const f of R.L.floors) if (rejoins(I, R, f)) try { holdLifts(R.L, partHosts(I, R)); rejoin(R.L, f, partHosts(I, R)); keepLifts(R.L, partHosts(I, R)); } catch (err) { console.warn('[interiors] could not rejoin stairwells', err); }
}

export function rejoinWells(svc: object, R: Ready, f: InteriorFloor) {
  const I = svc as Service;
  fitNow(f);
  if (!rejoins(I, R, f)) return;
  try { holdLifts(R.L, partHosts(I, R)); rejoin(R.L, f, partHosts(I, R)); keepLifts(R.L, partHosts(I, R)); } catch (err) { console.warn('[interiors] could not rejoin stairwells', err); }
}

export function trimWells(svc: object, R: Ready, p: Plan) {
  const I = svc as Service;
  if (!rejoins(I, R, p.floor)) return;
  dropStrays(p, R.L);
  seatCapStairs(p);
  joinTwins(p, R.L, partHosts(I, R), (k) => !!I.heroes!.inward?.(k));
}

export function hostWells(svc: object) {
  const I = svc as Service, stage = I.stage?.bind(I);
  if (!stage || !I.heroes) return;
  I.stage = async (R, f, ...rest) => {
    const hosts = I.heroes!.of(R.b.id).filter((h) => !h.broken && h.spec.partial);
    if (hosts.length && !R.units?.length && I.homesIn?.has(R.b.id)) {
      if (stackWaits(f)) fitNow(f);
      const st = await stage(R, f, ...rest);
      onBuilt(f, st.plan.links.filter((k) => k.kind === 'elevator').map((k) => st.plan.frame.toWorld(...k.at)));
      return st;
    }
    if (!rejoins(I, R, f)) { if (stackWaits(f)) fitNow(f); return stage(R, f, ...rest); }
    settleWells(svc, R);
    rejoinWells(svc, R, f);
    const st = await stage(R, f, ...rest);
    const before = st.plan.links.slice();
    dropStrays(st.plan, R.L);
    joinTwins(st.plan, R.L, hosts, (k) => !!I.heroes!.inward?.(k));
    if (st.stairs) st.stairs = dropFlights(st.plan, st.stairs, new Set(before.filter((l) => !st.plan.links.includes(l))));
    onBuilt(f, st.plan.links.filter((k) => k.kind === 'elevator').map((k) => st.plan.frame.toWorld(...k.at)));
    return st;
  };
}
