
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { routeOf, routingOf } from '../door-routes.ts';
import { behind } from '../far-doors-floor.ts';
import { floorsAt } from '../far-doors.ts';
import { admits, ahead, boundDoors, fittingOf } from '../hero-site.ts';
import { authoredRooms, type HeroHop, type HeroRoom, type HeroSpec } from '../hero-spec.ts';
import { edgeDist, inPoly, inRect, polyArea, rArea, rd, rectOf, rw, type Frame2 } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, frameFor, groundFloor, otherEntries } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';
import { doorY } from '../threshold.ts';
import { fillOf } from '../sc-fill/spec.ts';
import { FloorFit, type Around, type Gate } from './beside-floor.ts';
import { beforeFit, failsBeside, fitLater, fittedOf, keepEntries, keptEntries, keptFor, markFitted, tryLater, liftsKept, liftsOwned } from './beside-plan.ts';
import { sharesLabel } from '../fix/leave-ids.ts';
import { share } from '../int-interiors/way-down.ts';
import { setFirst } from './necks-hook.ts';
import { carriesOn, coreDoors, endCores, endedAuthored, endedRooms, replaceStairs, seatCores } from './staircore.ts';
import { authoredFloors } from './staircore-all.ts';
import { copiedTwins, noteTwins, reuseTwins, twinsNoted, twinsOf } from './beside-twins.ts';
import { NO_STAIR, behindCap, capDoors, capSettled, capShut, capWaits, isCapDoor } from './staircore-cap.ts';
import { coredOf, coresJoin, markCored, restoreEnds, type Cored } from './staircore-plan.ts';
import { coreDoor, coresOf, shutDoor, type CoreDoor } from './staircore-spec.ts';
import { markWells, misses, standOf, wellOfStair, wellsOn, type Well } from './walkstair-plan.ts';
import { dropHold, holdNow, holdWalkFloor, noteWalkCollider } from './walkstair-hold.ts';
import { refuseLids } from './walkstair-lid.ts';
import { accept, fitRefusal, refusal, refuse } from './walkstair-why.ts';
import { noteTallBefore } from './tall-plan.ts';
import { clearLandings, cutSky, fitTall, heldWithTall, heldWithoutTall, hasTallFor, holdTall, noteUnder, refitTall, tallDoor, tallOver } from './tall-fit.ts';
import { hasRake } from './tall-rake.ts';
import { mayRake, noteRakes } from './tall-rooms.ts';
import { seatWalks } from './walkstair-seat.ts';
import { keepLeft } from './beside-left.ts';
import { fitAlone, keepOver, settleOver, stackLater, trialWaits } from './beside-over.ts';
import { crowdedBy } from './walkstair-fit.ts';
import { beyond, landingOf, sideOf, shareRooms, walkOf, walksOf, type WalkStair } from './walkstair-spec.ts';

export { faceBeside, fitNow, keepLandings } from './beside-plan.ts';
export { keepWalkFloorOut, type KeepOut } from './walkstair-hold.ts';

interface Hosted { spec: HeroSpec; broken: boolean; loaded?: { v: ArrayLike<number>; i: ArrayLike<number> } | null; colliderOnly?(): Promise<{ v: ArrayLike<number>; i: ArrayLike<number> } | null>; known?(): Promise<void> }
interface Roster { of(id: string): readonly Hosted[]; inward?(k: HeroHop): unknown; values?(): Iterable<Hosted> }
interface Crossing { b: Building; host: Building; door: Entrance }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

type Saved = { f: InteriorFloor; rooms: InteriorFloor['rooms']; openings: InteriorFloor['openings']; links: InteriorFloor['links']; m: ReturnType<typeof fittedOf>; walks: unknown; c: Cored | undefined };
const save = (f: InteriorFloor): Saved => ({ f, rooms: f.rooms, openings: f.openings, links: f.links, m: fittedOf(f), walks: (f as { walks?: unknown }).walks, c: coredOf(f) });
const undo = (s: Saved) => { markCored(s.f, s.c); s.f.rooms = s.rooms; s.f.openings = s.openings; if (s.links) s.f.links = s.links; else delete s.f.links; markFitted(s.f, s.m); if (s.walks) (s.f as { walks?: unknown }).walks = s.walks; else markWells(s.f, []); };

interface Service {
  heroes?: Roster; homesIn?: Map<string, unknown>;
  prepare?(b: Building): Promise<{ b: Building; L: InteriorLayout; ents: Entrance[]; generated: boolean; units: unknown[] }>;
  passageList?(): Crossing[];
}

const rakeNow = (hosts: readonly Hosted[]) => {
  for (const h of hosts) if (h.loaded && !h.broken && !hasRake(h.spec)) noteRakes(h.spec, h.loaded.v, h.loaded.i);
};

export async function readyRakes(hosts: readonly Hosted[]) {
  if (!hosts.some((h) => h.spec.partial || fillOf(h.spec))) return;
  rakeNow(hosts);
  await Promise.all(hosts.filter((h) => !h.broken && !hasRake(h.spec) && h.colliderOnly).map(async (h) => {
    try {
      await h.known?.();
      if (!mayRake(h.spec)) return;
      const c = await h.colliderOnly!();
      if (c) noteRakes(h.spec, c.v, c.i);
    } catch (err) { console.warn(`[interiors] could not read the collider of ${h.spec.id}`, err); }
  }));
}

export function hostBeside(ctx: { geo: { height(x: number, z: number): number } }, svc: object) {
  const I = svc as Service, was = I.prepare?.bind(I);
  if (!was || !I.heroes) return;
  I.prepare = async (b) => {
    const R = await was(b);
    await readyRakes(I.heroes!.of(R.b.id));
    fitBeside(R.L, R.b, R.ents, R.generated, I.heroes!, !!I.homesIn?.has(R.b.id) || R.units.length > 0, (x, z) => ctx.geo.height(x, z), () => I.passageList?.() ?? []);
    return R;
  };
}

export function fitBeside(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, roster: Roster, skip: boolean, ground?: (x: number, z: number) => number, crossings?: () => Crossing[]): InteriorLayout {
  const all = (roster?.of?.(b.id) ?? []).filter((h) => !h.broken && h.spec.b.id === b.id);
  const closed = (why: string) => { for (const h of all) for (const w of walksOf(h.spec)) refuse(h.spec.id, w.hop.id, why); return L; };
  if (skip) return closed('closed: the generated floors hold homes or units');
  if (!L?.floors?.length) return closed('missing: the building has no generated floors');
  const parts = all.map((h) => h.spec).filter((s) => s.partial && !(s as { behind?: unknown }).behind && s.hops.some((k) => k.leave));
  if (!parts.length || all.some((h) => !fittingOf(h.spec)?.only && !h.spec.partial)) return closed('closed: an authored interior takes the whole building');
  if (keptEntries(L, ents)) return L;
  beforeFit.see?.(L);
  const floors = L.floors, saved = L.floors.map(save);
  for (const s of all) for (const f of floors) { const l = s.spec.levels.find((q) => q.level === f.level); if (l?.box && l.rooms && f.rooms) share(l, f); }
  setFirst((_L, P, again) => (failsBeside(P) ? again() : P));
  try {
    const specs = all.map((h) => h.spec), chief = parts.find((s) => !fittingOf(s)?.only), R = chief && routingOf(chief);
    const floorOf = (e: Entrance) => (generated ? groundFloor(L) : entryFloor(L, ents, e, b.entrances));
    const ways = generated || !crossings ? [] : crossings().filter((q) => q.b.id === b.id || q.host.id === b.id);
    const gates = new Map<InteriorFloor, Gate[]>();
    const add = (g: Gate) => { const f = floorOf(g.e); gates.set(f, [...(gates.get(f) ?? []), g]); };
    if (R) for (const r of R.routes) if (r.to === 'generated' && r.b === b.id) add({ e: r.door, behind: true });
    if (!chief) for (const e of ents) if (!specs.some((s) => admits(s, {}, e)) && !ways.some((q) => q.b.id === b.id && gap(q.door.at, e.at) < 0.5)) add({ e, behind: false });
    for (const q of ways) if (q.b.id === b.id && !(chief && routeOf(chief, q.door))) add({ e: q.door, behind: false });
    if (!generated) keepEntries(L, otherEntries(L, ents, b.entrances));

    const hops = parts.flatMap((s) => s.hops.filter((k) => k.leave && !roster.inward?.(k)));
    const incoming: { level: number; at: XZ; label: string }[] = [];
    for (const h of roster.values?.() ?? []) if (!h.broken) for (const k of fittingOf(h.spec)?.links ?? []) if (k.to === b.id) incoming.push({ level: k.level, at: k.arrive ?? ahead(k.at.at, k.at.yaw, 1.5), label: k.label });

    rakeNow(all);
    const owner = (w: WalkStair) => parts.find((s) => s.hops.includes(w.hop))!;
    const base = Number.isFinite(b.baseY) ? b.baseY : 0, stairs = clearLandings(specs, parts.flatMap((s) => walksOf(s).filter((w) => !roster.inward?.(w.hop))), owner);
    if (stairs.length) { for (const h of all) noteWalkCollider(h.spec, h.loaded); shareRooms(stairs, specs.map(authoredRooms)); }
    const cored = parts.some((s) => coresOf(s).length > 0), baseY = Number.isFinite(b.baseY) ? b.baseY : 0;
    let above = new Set<InteriorFloor>(), below = new Set<InteriorFloor>();
    if (cored) {
      seatCores(L, baseY, parts, generated, ground, stairs);
      const gone = authoredFloors(L, parts), street = L.floors.indexOf(groundFloor(L));
      for (const f of gone) { const below = L.floors[L.floors.indexOf(f) - 1]; if (below) below.links = []; }
      if (gone.length) {
        L.floors = L.floors.filter((f) => !gone.includes(f));
        if (L.floors.length && !generated) keepEntries(L, (keptFor(floors[0]) ?? otherEntries(L, ents, b.entrances)).filter((q) => L.floors.includes(q.floor)));
      }
      above = new Set(floors.slice(street + 1)); below = new Set(floors.slice(0, street));
      for (const s of parts) for (const k of s.hops) capSettled(k);
      for (const s of parts) for (const k of s.hops) if (k.leave) shutDoor(k, isCapDoor(k) || gone.some((f) => f.level === k.to.level) || (!!coreDoor(k) && !L.floors.some((f) => f.level === k.to.level)));
      if (!L.floors.length) { for (const s of parts) { s.partial = false; for (const k of s.hops) if (k.leave) shutDoor(k); } return closed('closed: the authored interior holds every room'); }
      replaceStairs(L, baseY, parts, stairs);
    }
    if (cored) for (const w of stairs) {
      const rooms = w.rooms, on = stairs.filter((q) => q.hop.to.level === w.hop.to.level).flatMap((q) => coresOf(owner(q)).filter((c) => carriesOn(owner(q), c, q)).map((c) => ({ q, c })));
      if (on.length && rooms) w.rooms = () => on.reduce((list, { q, c }) => endedAuthored(owner(q), c, q, list), rooms());
    }
    const met = stairs.length ? seatWalks(L, baseY, stairs, generated, ground, (w) => owner(w).id) : [];
    if (cored) endCores(L, parts, met, (w) => owner(w).id);
    const g = L.floors.indexOf(groundFloor(L));
    const height = (chief && boundDoors(chief)?.height) ?? ((d: Entrance) => doorY(d) ?? ground?.(d.at[0], d.at[1]) ?? (b.baseY || 0));
    const todo = new Map<InteriorFloor, { C: Around; rooms: HeroRoom[]; wells: Well[]; held: Polygon[] }>();
    const twinsAt = twinsOf(L, specs, hops, `${L.name ?? ''} ${b.name ?? ''}`), host = String(L.kind ?? '');
    L.floors.forEach((f, i) => {
      const levels = parts.flatMap((s) => s.levels.filter((l) => l.level === f.level)), here = met.filter((w) => w.hop.to.level === f.level && !w.level), shaft = coredOf(f), over = tallOver(specs, f, base, here.map((w) => wellOfStair(w, owner(w).id)));
      noteUnder(specs, f, base);
      const doors: (CoreDoor & { stair?: string })[] = cored ? parts.flatMap((s): (CoreDoor & { stair?: string })[] => [...coreDoors(s), ...capsOn(s, L, f)]).filter((d) => d.hop.to.level === f.level) : [];
      for (const s of specs) for (const k of s.hops) if (isCapDoor(k) && k.to.level === f.level) {
        shutDoor(k, true);
        capSettled(k);
        if (doors.some((q) => q.hop === k) && !fittedOf(f)) capWaits(k);
        if (!doors.some((q) => q.hop === k)) refuse(s.id, k.id, `${NO_STAIR} on floor ${f.level}`);
      }
      if (shaft && doors.length && fittedOf(f) && !f.rooms.some((r) => r.home)) {
        const laid = parts.flatMap((s) => coreDoors(s).filter((d) => d.hop.to.level === f.level).map((d) => ({ id: d.hop.id, hero: s.id, at: d.at, n: d.n, yaw: d.yaw, stand: d.stand, width: d.width, walk: met.some((w) => w.hop === d.hop) })));
        markCored(f, { ...shaft, doors: laid });
        const walked = parts.flatMap((s) => coreDoors(s).flatMap((d) => { const w = walkOf(d.hop); return w && d.hop.to.level === f.level && met.includes(w) ? [wellOfStair(w, s.id)] : []; }));
        if (walked.length) markWells(f, [...wellsOn(f), ...walked]);
        for (const w of walked) accept(w.hero, w.id);
      }
      if (!fittedOf(f)) dropHold(f);
      const twins = twinsAt(f);
      if ((!levels.length && !here.length && !shaft?.held.length && !over.length) || fittedOf(f) || f.rooms.some((r) => r.home)) {
        if (!fittedOf(f) && !f.rooms.some((r) => r.home)) reuseTwins(f, twins, host);
        for (const s of specs) for (const k of s.hops) if (isCapDoor(k) && k.to.level === f.level) { capSettled(k); shutDoor(k, !wellsOn(f).some((q) => q.id === k.id)); }
        if (here.length && fittedOf(f)) holdWalkFloor(f, [], here, (w) => owner(w).id);
        for (const w of here) if (!wellsOn(f).some((q) => q.id === w.hop.id)) refuse(owner(w).id, w.hop.id, refusal(owner(w).id, w.hop.id) ?? `closed: generated floor ${f.level} holds homes or was fitted before`);
        cutSky(f, over, base, wellsOn(f));
        return;
      }
      const rooms = levels.flatMap((l) => l.rooms), wells = here.map((w) => ({ ...wellOfStair(w, owner(w).id), hall: `walk-${w.hop.id}` }));
      const shafts = new Set(parts.flatMap((s) => coresOf(s).flatMap((c) => c.rooms.filter((r) => r.room.polygon[0].every(([x, z]) => inPoly(c.outline, x, z) || edgeDist(c.outline, x, z) < 1)))));
      const held = rooms.filter((r) => !shafts.has(r) || !shaft).map((r) => r.room.polygon), served = met.filter((w) => w.hop.to.level === f.level);
      todo.set(f, { rooms, wells, held, C: {
        ...(shaft && { cores: { held: shaft.held, doors: doors.map((d) => ({ id: d.hop.id, at: d.at, n: d.n, width: d.width, landing: declared(d), ...(d.stair && { stair: d.stair }) })), up: shaft.up, down: shaft.down } }),
        walks: wells.map((w) => ({ well: w.well, land: landOf(w), stand: standOf(w), hall: w.hall, height: w.height })),
        L, i, b, ents, generated, outlines: rooms.filter((r) => r.room.kind !== 'void' && r.room.polygon?.[0]?.length > 2).map((r) => r.room.polygon), held: served.length ? holdWalkFloor(f, held, served, (w) => owner(w).id) : held, twins: new Set(rooms.map((r) => r.source).filter(Boolean)),
        hops: [...hops.filter((k) => nearestFloor(L, k.to.level) === f && !here.includes(walkOf(k)!) && !coreDoor(k)).map((k) => ({ id: k.id, twin: sharesLabel(k), at: k.to.at, label: k.label, exact: k.exact, climbs: k.to.level !== k.at.level })),
          ...incoming.filter((k) => nearestFloor(L, k.level) === f).map((k) => ({ at: k.at, label: k.label, exact: true, climbs: false }))],
        gates: gates.get(f) ?? [], crossings: ways.filter((q) => q.host.id === b.id && i === g).map((q) => q.door.at),
        home: cored ? (below.has(f) ? 'up' : above.has(f) ? 'down' : null) : i < g ? 'up' : i > g ? 'down' : null,
        ...(specs.some((s) => s.id.startsWith('int_sc_')) && { loose: true }),
      } });
      noteTwins(todo.get(f)!.C, twins);
      todo.get(f)!.C.copied = copiedTwins(twins, host);
      if (over.length) noteTallBefore(f, f.rooms.filter((r) => r?.kind !== 'void' && r?.polygon?.[0]?.length > 2).map((r) => r.polygon), [...todo.get(f)!.C.held, ...(shaft?.held ?? [])]);
      holdTall(todo.get(f)!.C, over, f);
    });
    const homes = new Map<InteriorFloor, 'up' | 'down'>();
    for (const [f, t] of todo) {
      if (!t.C.home) continue;
      const far = L.floors[L.floors.indexOf(f) + (t.C.home === 'up' ? -1 : 1)];
      if (!far) continue;
      homes.set(f, t.C.home);
      const q = todo.get(far)?.C;
      t.C.beyond = !q || q.hops.length + q.gates.length + q.crossings.length + (q.walks?.length ?? 0) + (q.cores?.doors.length ?? 0) > 0;
      const i = L.floors.indexOf(f), up = f.links ?? [], down = L.floors[i - 1]?.links ?? [];
      if (t.C.beyond) keepOver(f, up.filter((k) => k?.kind === 'elevator' && k.at && down.some((d) => d?.kind === 'elevator' && d.at && gap(d.at, k.at) < 2.5)).map((k) => k.at));
    }
    const here = (f: InteriorFloor) => met.filter((w) => w.hop.to.level === f.level).map((w) => w.hop);
    let dropping = false;
    const unfitted = (f: InteriorFloor, C: Around, held: Polygon[]) => {
      const wells = wellsOn(f), open = wells.flatMap((w) => [[w.well], [landOf(w)]]);
      if (keepLeft(f, C, [...held, ...(coredOf(f)?.held ?? [])], open)) return;
      for (const k of hops) if (nearestFloor(L, k.to.level) === f) shutDoor(k, true);
    };
    const fit = (f: InteriorFloor, frame?: Frame2) => {
      const t = todo.get(f), C = t?.C, why = fitOnce(f, frame);
      if (C) for (const s of specs) for (const k of s.hops) if (isCapDoor(k) && k.to.level === f.level) { capSettled(k); shutDoor(k, capShut(k) || !wellsOn(f).some((q) => q.id === k.id)); }
      if (t && C && why !== 'ok' && why !== 'clear' && why !== 'none' && !fittedOf(f) && t.rooms.length && !dropping && L.floors.includes(f)) unfitted(f, C, t.held);
      if (C && L.floors.includes(f)) reuseTwins(f, twinsNoted(C), host, C.hops.map((h) => h.at));
      return why;
    };
    const fitOnce = (f: InteriorFloor, frame?: Frame2) => {
      const t = todo.get(f);
      if (!t) return 'none';
      todo.delete(f);
      t.C.i = L.floors.indexOf(f);
      if (t.C.i < 0) { for (const w of t.wells) refuse(w.hero, w.id, `missing: generated floor ${f.level} was left out`); return 'none'; }
      const ended = new Set([...endedRooms(f, specs)].map((r) => r.room.polygon));
      if (ended.size && t.C.outlines) t.C.outlines = t.C.outlines.filter((q) => !ended.has(q));
      const F = frame ?? frameFor(f, footprintOf(b));
      const wells = t.wells.slice();
      rakeNow(all);
      refitTall(t.C, f, specs, base, wells);
      return fitTall(t.C, f, t.rooms, t.wells, () => { t.C.lifts = liftsKept(f); t.C.owned = liftsOwned(f); return fitOne(f, t, F); }, base, specs, () => wellsOn(f), () => { t.wells = wells.slice(); return heldWithoutTall(t.C); });
    };
    const fitOne = (f: InteriorFloor, t: NonNullable<ReturnType<typeof todo.get>>, F: Frame2) => {
      if (!t.wells.length) {
        const now = holdNow(f);
        if (now) t.C.held = heldWithTall(t.C, now.held);
        let why = fitFloor(t.C, specs, height, F, [], undefined, unfitted);
        if (why !== 'ok' && why !== 'empty' && t.C.lifts?.length) { t.C.lifts = []; why = fitFloor(t.C, specs, height, F, [], undefined, unfitted); }
        if (why !== 'ok' && t.C.held.length > heldWithTall(t.C, t.held).length) { refuseLids(L, f); dropHold(f); t.C.held = heldWithTall(t.C, t.held); why = fitFloor(t.C, specs, height, F, [], undefined, unfitted); }
        if (why !== 'ok' && t.C.cores && !hasTallFor(t.C)) for (const d of t.C.cores.doors) { const k = hops.find((q) => q.id === d.id); if (k) shutDoor(k); }
        return why;
      }
      for (const w of t.wells) accept(w.hero, w.id);
      const now = holdNow(f);
      if (now) {
        const off = (w: Well) => now.refused.some((q) => q.hop.id === w.id && owner(q).id === w.hero);
        t.C.held = heldWithTall(t.C, now.held);
        t.C.walks = t.C.walks!.filter((_, n) => !off(t.wells[n]));
        t.wells = t.wells.filter((w) => !off(w));
      }
      const restore = (left: string[]) => { restoreEnds(f, left); if (t.C.cores) t.C.cores = { ...t.C.cores, held: coredOf(f)!.held }; };
      restore(t.wells.map((w) => w.id));
      const lost = here(f).filter((k) => !coreDoor(k)), walks = t.C.walks!;
      const before: Saved[] = [];
      let why = t.wells.length ? fitFloor(t.C, specs, height, F, t.wells, before, unfitted) : 'walk';
      if (t.C.lifts?.length && t.wells.some((w) => refusal(w.hero, w.id))) {
        for (const w of t.wells) accept(w.hero, w.id);
        before.forEach(undo);
        before.length = 0;
        t.C.lifts = [];
        why = fitFloor(t.C, specs, height, F, t.wells, before, unfitted);
      }
      if (t.wells.some((w) => refusal(w.hero, w.id)) && walks.some((w, n) => gap(w.land[0], w.land[1]) > t.wells[n].width + 0.1)) {
        const was = t.wells.map((w) => refusal(w.hero, w.id)), fitted = before.map((s) => save(s.f));
        for (const w of t.wells) accept(w.hero, w.id);
        before.forEach(undo);
        t.C.walks = walks.map((w, n) => ({ ...w, land: landingOf(t.wells[n]) }));
        const again = fitFloor(t.C, specs, height, F, t.wells, undefined, unfitted), missed = t.wells.filter((w) => refusal(w.hero, w.id)).length;
        if (again === 'ok' && (why !== 'ok' || missed < was.filter(Boolean).length)) why = again;
        else {
          fitted.forEach(undo);
          t.wells.forEach((w, n) => (was[n] ? refuse(w.hero, w.id, was[n]!, true) : accept(w.hero, w.id)));
        }
      }
      if (why === 'ok') { for (const w of t.wells) { const m = refusal(w.hero, w.id), r = m && crowdedBy(w, t.rooms); if (m) refuse(w.hero, w.id, r ? `${m} (authored room ${r.room.id})` : m); } restore(wellsOn(f).map((w) => w.id)); if (!wellsOn(f).length) { refuseLids(L, f); dropHold(f); } return why; }
      for (const w of t.wells) { const m = refusal(w.hero, w.id) ?? fitRefusal(why), r = crowdedBy(w, t.rooms); refuse(w.hero, w.id, r ? `${m} (authored room ${r.room.id})` : m); }
      refuseLids(L, f);
      dropHold(f);
      restore([]);
      t.C.held = heldWithTall(t.C, t.held);
      t.C.walks = [];
      t.C.hops.push(...lost.map((k) => ({ id: k.id, twin: sharesLabel(k), at: k.to.at, label: k.label, exact: k.exact, climbs: true })));
      return t.rooms.length || hasTallFor(t.C) || t.C.cores ? fitFloor(t.C, specs, height, F, [], undefined, unfitted) : 'none';
    };

    if (chief && !ways.length) for (const top of [false, true]) {
      while (L.floors.length > 1) {
        const end = L.floors[top ? L.floors.length - 1 : 0], t = todo.get(end);
        if (!t || (hasTallFor(t.C) && !t.rooms.length) || t.C.hops.length || t.wells.length || t.C.gates.length || otherEntries(L, ents, b.entrances).some((q) => q.floor === end) || leftOver(end, t.rooms) > 400) break;
        dropping = true;
        const why = fit(end);
        dropping = false;
        if (why !== 'empty') { if (why !== 'ok' && why !== 'clear' && why !== 'none' && !fittedOf(end) && t.rooms.length) unfitted(end, t.C, t.held); break; }
        const next = L.floors[top ? L.floors.length - 2 : 1];
        L.floors = L.floors.filter((f) => f !== end);
        if (top) delete next.links;
        else if (!fittedOf(next)) markFitted(next, { held: [], starts: [], exits: next.openings.filter((o) => o.kind === 'exit').map((o) => o.at), landings: [] });
      }
    }
    if (ways.some((q) => q.host.id === b.id)) for (const f of [...todo.keys()].sort((m, n) => Math.abs(todo.get(m)!.C.i - g) - Math.abs(todo.get(n)!.C.i - g))) fit(f);
    for (const f of homes.keys()) if (!todo.has(f)) keepOver(f, null);
    for (const f of todo.keys()) fitLater(f, (frame) => { fit(f, frame); });
    const order = L.floors.slice().sort((m, n) => Math.abs(L.floors.indexOf(m) - g) - Math.abs(L.floors.indexOf(n) - g) || n.level - m.level);
    stackLater(L, () => {
      for (const f of order) {
        if (!todo.has(f)) continue;
        fitAlone(f);
        keepOver(f, null);
        if (trialWaits(f)) new Plan(L, L.floors.indexOf(f), b, frameFor(f, footprintOf(b)), ents, generated);
      }
      for (const f of order) if (homes.has(f)) settleOver(L, L.floors.indexOf(f), homes.get(f)!, (j) => new Plan(L, j, b, frameFor(L.floors[j], footprintOf(b)), ents, generated));
    });
  } catch (err) {
    console.warn(`[interiors] could not fit ${b.id} around its authored interior`, err);
    L.floors = floors;
    keepEntries(L, null);
    saved.forEach((s) => { undo(s); fitLater(s.f, null); });
    closed(fitRefusal('error'));
  }
  return L;
}

function leftOver(f: InteriorFloor, held: HeroRoom[]) {
  let left = 0;
  for (const r of f.rooms) {
    if (r?.kind === 'void' || !r?.polygon?.[0]?.length) continue;
    const a = polyArea(r.polygon), q = rectOf(r.polygon[0]), n = Math.max(2, Math.min(8, Math.ceil(Math.sqrt(rArea(q)) / 3)));
    let seen = 0, out = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = q.x0 + ((i + 0.5) / n) * rw(q), z = q.z0 + ((j + 0.5) / n) * rd(q);
      if (!inPoly(r.polygon, x, z)) continue;
      seen++;
      if (!held.some((h) => inRect(h.box, x, z) && inPoly(h.room.polygon, x, z))) out++;
    }
    if (seen) left += (a * out) / seen;
  }
  return left;
}

 
function landOf(w: Well): XZ[] {
  const sides = w.well.map((p) => sideOf(w, p[0], p[1])), lo = Math.min(-w.width / 2, ...sides), hi = Math.max(w.width / 2, ...sides);
  return [beyond(w, 0, lo), beyond(w, 0, hi), beyond(w, w.landing, hi), beyond(w, w.landing, lo)];
}

function capsOn(s: HeroSpec, L: InteriorLayout, f: InteriorFloor): (CoreDoor & { stair: string })[] {
  const i = L.floors.indexOf(f), links = [...(f.links ?? []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l.kind !== 'elevator');
  return capDoors(s).flatMap((d) => {
    if (d.hop.to.level !== f.level) return [];
    const r = f.rooms.find((q) => q.polygon?.[0]?.length > 2 && normKind(q.kind, String(L.kind ?? '')) === 'stairs' && behindCap(d, q.polygon) && links.some((l) => inPoly(q.polygon, ...l.at) || edgeDist(q.polygon, ...l.at) < 1.5));
    return r ? [{ ...d, stair: r.id }] : [];
  });
}
const allDoors = (s: HeroSpec) => [...coreDoors(s), ...capDoors(s)];

function declared(d: CoreDoor) {
  const w = walkOf(d.hop);
  return w ? w.landing + Math.max(0, (w.at[0] - d.at[0]) * d.n[0] + (w.at[1] - d.at[1]) * d.n[1]) : 2;
}

const intruding = (C: Around, specs: HeroSpec[]) => intrudingAt(C.L.floors[C.i], (Number.isFinite(C.b.baseY) ? C.b.baseY : 0) + C.L.floors[C.i].y, specs);
export function intrudingAt(f: InteriorFloor, y: number, specs: HeroSpec[]): { low: Polygon[]; high: Polygon[] } {
  const low: Polygon[] = [], high: Polygon[] = [], ended = endedRooms(f, specs);
  for (const s of specs) for (const l of s.levels) for (const r of l.rooms) {
    if (ended.has(r)) continue;
    const a = Math.min(r.y, r.spot.y), b = r.y + Math.max(2, r.h);
    if (a < y - 0.05 && b > y - 1 && (l.level === f.level || b > y + 0.3)) low.push(r.room.polygon);
    if (a < y + f.height + 0.5 && b > y + f.height && (l.level === f.level || a < y + f.height - 0.3)) high.push(r.room.polygon);
  }
  return { low, high };
}

function fitFloor(C: Around, specs: HeroSpec[], height: (d: Entrance) => number, frame: Frame2, wells: Well[] = [], before?: Saved[], unfitted?: (f: InteriorFloor, C: Around, held: Polygon[]) => void): string {
  const { L, i, b, ents, generated } = C, f = L.floors[i], was = fittedOf(f);
  const reuse = () => reuseTwins(f, twinsNoted(C), String(L.kind ?? ''), C.hops.map((h) => h.at));
  const build = () => new Plan(L, i, b, frame, ents, generated);
  const keep = () => [f, L.floors[i - 1]].filter(Boolean).map(save);
  let mine = keep(), why = 'ok', last: Plan | undefined, held: Saved[] | undefined;
  const tall = (s: HeroSpec, d: CoreDoor) => { const w = walkOf(d.hop); return w ? tallDoor(C, w, s.origin[1]) : null; };
  if (C.cores) for (const s of specs) for (const d of coreDoors(s)) {
    const m = d.hop.to.level === f.level ? tall(s, d) : null;
    if (m) refuse(s.id, d.hop.id, m);
  }
  try {
    const P0 = build();
    mine = keep();
    before?.push(...mine);
    C.gates = C.gates.map((q) => { if (!q.behind) return q; const o = behind(P0, q.e, floorsAt(specs, height(q.e))); return o ? { ...q, at: o.at, exit: o.exit } : q; });
    const had0 = had(C, P0);
    for (const borrow of [false, true]) {
      if (borrow) { if (C.cores && !wells.length) held = keep(); mine.forEach(undo); C.gates = C.gates.map((q) => (q.behind && q.at && last && !behind(last, q.e, floorsAt(specs, height(q.e))) ? { ...q, borrow: true } : q)); }
      let fit = new FloorFit(C, P0), o = fit.run();
      if ((!o.done ? o.why === 'empty' : fit.bare) && C.hops.length && !wells.length) {
        const tried = keep();
        mine.forEach(undo);
        C.left = true;
        const more = new FloorFit(C, P0), got = more.run();
        C.left = false;
        if (got.done) { fit = more; o = got; } else tried.forEach(undo);
      }
      wells.forEach((w, n) => { const m = fit.missed.get(C.walks![n]); if (m) refuse(w.hero, w.id, m, true); else accept(w.hero, w.id); });
      if (!o.done) { why = o.why; break; }
      reuse();
      const shaft = coredOf(f);
      if (shaft && C.cores) {
        const doors = specs.flatMap((s) => allDoors(s).flatMap((d) => fit.cored.filter((q) => q.id === d.hop.id && d.hop.to.level === f.level && !tall(s, d)).map((q) => ({ id: q.id, hero: s.id, at: d.at, n: d.n, yaw: d.yaw, stand: q.stand, width: d.width, ...(isCapDoor(d.hop) && { stair: true }) }))));
        markCored(f, { ...shaft, doors });
        for (const s of specs) for (const d of allDoors(s)) if (d.hop.to.level === f.level) {
          const shut = !doors.some((q) => q.id === d.hop.id);
          shutDoor(d.hop, shut);
          if (shut && isCapDoor(d.hop) && C.cores?.doors.some((q) => q.id === d.hop.id)) refuse(s.id, d.hop.id, 'fit: the generated stair room behind this cap door could not be kept');
        }
      }
      const kept = fit.walks.map((q) => ({ ...wells[C.walks!.indexOf(q.w)], hall: q.w.hall }));
      if (shaft && C.cores) {
        const doors = coredOf(f)!.doors;
        for (const s of specs) for (const d of allDoors(s)) {
          const w = walkOf(d.hop);
          if (isCapDoor(d.hop) && !doors.some((q) => q.id === d.hop.id)) continue;
          if (!w || d.hop.to.level !== f.level) continue;
          if (tall(s, d)) { if (isCapDoor(d.hop)) { shutDoor(d.hop, true); refuse(s.id, d.hop.id, tall(s, d)!); } continue; }
          const q = doors.find((o) => o.id === d.hop.id);
          if (!q || Math.abs((Number.isFinite(b.baseY) ? b.baseY : 0) + f.y - w.y) > 0.05) { if (isCapDoor(d.hop)) shutDoor(d.hop, true); refuse(s.id, w.hop.id, q ? 'height: the floor stands off the door' : 'fit: the door leads nowhere'); continue; }
          q.walk = true; accept(s.id, w.hop.id);
          kept.push(wellOfStair(w, s.id));
        }
      }
      if (wells.length || kept.length) {
        const { low, high } = intruding(C, specs);
        markWells(f, kept, low, high);
      }
      if (!C.gates.length && !generated && !wells.length && !C.cores && !hasTallFor(C)) {
        const [own, low] = mine, set = low?.f.links;
        tryLater(f, (B) => {
          if (!check(C, had0, B, specs, height)) return false;
          undo(own);
          reuse();
          if (low?.links && low.f.links === set) low.f.links = low.links;
          if (C.held.length && unfitted) unfitted(f, C, C.held);
          return true;
        });
        break;
      }
      last = build();
      why = check(C, had0, last, specs, height) ?? 'ok';
      if (why !== 'door') break;
    }
    if (C.cores && last && !wells.length && why !== 'ok') { if (!fittedOf(f) && held) held.forEach(undo); if (fittedOf(f)) why = 'ok'; }
  } catch (err) { console.warn(`[interiors] could not fit ${b.id} around its authored interior`, err); why = 'error'; }
  for (const s of specs) for (const k of s.hops) if (isCapDoor(k) && k.to.level === f.level) capSettled(k);
  if (why !== 'ok') { mine.forEach(undo); markFitted(f, was); for (const s of specs) for (const k of s.hops) if (isCapDoor(k) && k.to.level === f.level) shutDoor(k, true); }
  return why;
}

const lands = (P: Plan, at: XZ, exact: boolean) => {
  const q = P.frame.toLocal(at[0], at[1]);
  if (P.nearest(q[0], q[1], 30, (k) => !!P.reach[k] && P.free(k) && P.rooms[P.cellRoom[k]].kind !== 'reserved') >= 0) return true;
  return !exact && !!P.landingNear(q);
};
const had = (C: Around, A: Plan) => ({ up: A.links.some((l) => l.up), down: A.links.some((l) => l.down), hops: C.hops.map((h) => lands(A, h.at, h.exact)), exits: A.exits.length > 0, lost: A.rooms.reduce((s, r) => s + (r.reached || r.kind === 'reserved' ? 0 : r.area), 0) });
function check(C: Around, A: ReturnType<typeof had>, B: Plan, specs: HeroSpec[], height: (d: Entrance) => number): string | null {
  if (C.walks?.length) {
    const off = wellsOn(B.floor).filter((w) => { const m = misses(B, w); if (m) refuse(w.hero, w.id, `fit: walk: ${m}`, true); return m; });
    if (off.length) return 'walk';
  }
  const lost = B.rooms.reduce((s, r) => s + (r.reached || r.kind === 'reserved' ? 0 : r.area), 0);
  if (lost > (C.walks?.length || C.cores ? Math.max(6, A.lost + 6) : 6)) return 'unreached';
  for (const d of ['up', 'down'] as const) if (A[d] && !coresJoin(B.floor, d) && !(hasTallFor(C) && wellsOn(B.floor).length) && C.L.floors[B.index + (d === 'up' ? 1 : -1)] && !B.links.some((l) => l[d])) return 'links';
  if (C.hops.some((h, n) => A.hops[n] && !lands(B, h.at, h.exact))) return 'hop';
  for (const g of C.gates) {
    if (g.behind) {
      const ls = floorsAt(specs, height(g.e));
      if (g.at && !behind(B, g.e, ls)) return 'door';
    } else if (A.exits && !B.exits.length) return 'exit';
  }
  return null;
}
