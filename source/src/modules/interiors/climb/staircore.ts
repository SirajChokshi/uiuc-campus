
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, polyArea } from '../geom.ts';
import type { HeroHop, HeroRoom, HeroSpec } from '../hero-spec.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { isCapDoor } from './staircore-cap.ts';
import { coreLevel } from './staircore-level.ts';
import { coredOf, endCore, endsOn, markCored, type Cored } from './staircore-plan.ts';
import { coreDoor, coresOf, stairNumber, type CoreDoor, type StairCore } from './staircore-spec.ts';
import { shared, type Authored } from './walkstair-dips.ts';
import { pinFloor, seatWalks } from './walkstair-seat.ts';
import { agree, landingOf, type WalkStair } from './walkstair-spec.ts';

type Link = NonNullable<InteriorFloor['links']>[number];
const NEAR = 8;

const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const between = (a: Polygon, b: Polygon) => Math.min(...a[0].map((p) => off(b, p)), ...b[0].map((p) => off(a, p)));
const isStair = (r: InteriorRoom, host: string) => !!r?.polygon?.[0]?.length && normKind(r.kind, host) === 'stairs';
const isFlight = (l: Link) => !!l?.at && l.kind !== 'elevator';

interface Placed { core: StairCore; spec: HeroSpec; served: Set<number>; numbers: Set<string>; ids: Set<string> }

export const coreDoors = (spec: HeroSpec): CoreDoor[] => spec.hops.flatMap((k) => (isCapDoor(k) ? [] : coreDoor(k) ?? []));

export function seatCores(L: InteriorLayout, base: number, specs: HeroSpec[], generated: boolean, ground?: (x: number, z: number) => number, stairs?: readonly WalkStair[]) {
  const pins = new Map<number, WalkStair>();
  for (const s of specs) for (const d of coreDoors(s)) {
    const k = d.hop, had = pins.get(k.to.level);
    if (had) { if (!agree(had.y, k.at.y)) console.warn(`[interiors] ${s.id}: ${k.id} stands ${Math.abs(had.y - k.at.y).toFixed(2)} m off the other core doors on floor ${k.to.level}`); continue; }
    pins.set(k.to.level, { hop: k, at: d.at, n: d.n, yaw: d.yaw, y: k.at.y, up: true, width: d.width, height: 2.3, landing: 1.8, well: [], rails: false, hide: [], level: true });
  }
  if (!pins.size) return;
  for (const s of specs) for (const c of coresOf(s)) for (const n of c.levels) {
    const level = floorOf(s, n), l = s.levels.find((q) => q.level === n);
    if (!l || pins.has(level)) continue;
    const y = coreLevel(specs, level, stairs) ?? l.y;
    const hop: HeroHop = { id: c.id, kind: 'door', label: '', leave: true, exact: true, at: { at: c.outline[0][0], y, yaw: 0, level: n }, to: { at: c.outline[0][0], y, yaw: 0, level } };
    pins.set(level, { hop, at: hop.at.at, n: [0, 1], yaw: 0, y, up: true, width: 1, height: 2.3, landing: 1.8, well: [], rails: false, hide: [], level: true });
  }
  for (const w of seatWalks(L, base, [...pins.values()], generated, ground, () => '', true)) {
    const f = L.floors.find((q) => q.level === w.hop.to.level);
    if (f) pinFloor(f);
  }
}

function twins(f: InteriorFloor, list: Placed[], host: string, claimed: Set<string>) {
  const rooms = f.rooms.filter((r) => isStair(r, host)), out = new Map<Placed, InteriorRoom>(), used = new Set<InteriorRoom>();
  const take = (c: Placed, r: InteriorRoom | undefined) => { if (r && !used.has(r) && !out.has(c)) { out.set(c, r); used.add(r); } };
  for (const c of list) take(c, rooms.find((r) => c.ids.has(r.id)));
  for (const c of list) take(c, rooms.find((r) => !used.has(r) && c.numbers.has(stairNumber(r.name))));
  const pairs = list.filter((c) => !out.has(c)).flatMap((c) => rooms.filter((r) => {
    const n = stairNumber(r.name);
    return !used.has(r) && !claimed.has(r.id) && !(n && c.numbers.size && n !== stairNumber(c.core.id) && !c.numbers.has(n));
  }).map((r) => ({ c, r, d: between(c.core.outline, r.polygon) }))).filter((q) => q.d < NEAR).sort((a, b) => a.d - b.d);
  for (const q of pairs) take(q.c, q.r);
  return out;
}

export function replaceStairs(L: InteriorLayout, base: number, specs: HeroSpec[], walks: readonly WalkStair[] = []) {
  const list: Placed[] = specs.flatMap((spec) => coresOf(spec).map((core) => ({
    core, spec, served: new Set(core.levels.map((n) => floorOf(spec, n))),
    numbers: new Set([core.id, ...core.rooms.map((r) => r.room.name)].map(stairNumber).filter(Boolean)),
    ids: new Set([...core.replaces, ...core.rooms.map((r) => r.source).filter(Boolean)]),
  })));
  if (!list.length) return;
  const F = L.floors, host = String(L.kind ?? '');
  const claimed = new Set(specs.flatMap((s) => s.levels.flatMap((l) => l.rooms.filter((r) => !list.some((c) => c.core.rooms.includes(r))).map((r) => r.source).filter(Boolean))));
  const found = F.map((f) => twins(f, list, host, claimed));
  for (const c of list) for (const t of found) { const n = stairNumber(t.get(c)?.name); if (n) c.numbers.add(n); }
  const owner = F.map((f) => twins(f, list, host, claimed));

  const ofLink = (i: number, l: Link) => {
    let best: Placed | undefined, bd = 2.5;
    for (const j of [i, i + 1]) {
      if (!F[j]) continue;
      const stairs = F[j].rooms.filter((r) => isStair(r, host)).map((r) => ({ r, d: off(r.polygon, l.at) })).sort((a, b) => a.d - b.d);
      const r = stairs[0];
      if (!r || r.d > bd) continue;
      const c = list.find((q) => owner[j].get(q) === r.r);
      if (c) { best = c; bd = r.d; } else if (r.d < bd) { best = undefined; bd = r.d; }
    }
    if (best || bd < 1) return best;
    return list.find((c) => off(c.core.outline, l.at) < 1.5 && !owner[i].has(c));
  };

  const walksOn = (c: Placed, a: number, b: number) => c.spec.stairs.some((k) => {
    const x = floorOf(c.spec, k.at.level), y = floorOf(c.spec, k.to.level);
    return Math.min(x, y) <= a && Math.max(x, y) >= b && off(c.core.outline, k.at.at) < 2 && off(c.core.outline, k.to.at) < 2;
  });
  const marks: Cored[] = F.map((f, i) => {
    const y = base + f.y, held: Polygon[] = [], low: Polygon[] = [], high: Polygon[] = [];
    for (const c of list) {
      const { core, served } = c, on = served.has(f.level);
      if (on || (core.lo < y + 1 && core.hi > y + 1.5)) held.push(core.outline);
      if ((core.lo < y - 0.05 && core.hi > y + 0.05) || (on && F[i - 1] && walksOn(c, F[i - 1].level, f.level))) low.push(core.outline);
      if ((core.lo < y + f.height + 1.5 && core.hi > y + f.height + 0.05) || (on && F[i + 1] && walksOn(c, f.level, F[i + 1].level))) high.push(core.outline);
    }
    return {
      held, low, high, doors: [], dropped: [], rising: [], falling: [],
      up: list.some((c) => !!F[F.indexOf(f) + 1] && c.served.has(f.level) && c.served.has(F[F.indexOf(f) + 1].level)),
      down: list.some((c) => !!F[F.indexOf(f) - 1] && c.served.has(f.level) && c.served.has(F[F.indexOf(f) - 1].level)),
    };
  });

  const kept = new Set<InteriorRoom>();
  F.forEach((f, i) => {
    const links = f.links ?? [], next = F[i + 1];
    if (!links.length) return;
    const gone = new Set<Link>(), ends: Link[] = [];
    for (const l of links) {
      if (!isFlight(l)) continue;
      const c = ofLink(i, l);
      if (!c) continue;
      const a = c.served.has(f.level), b = !!next && c.served.has(next.level);
      if (a && (b || !next)) gone.add(l);
      else if ((a || b) && next && walksOn(c, f.level, next.level)) gone.add(l);
      else if (a || b) ends.push(l);
    }
    if (ends.length) {
      const other = links.some((l) => isFlight(l) && !gone.has(l) && !ends.includes(l))
        || walks.some((w) => !w.level && Math.min(w.hop.at.level, w.hop.to.level) <= f.level && Math.max(w.hop.at.level, w.hop.to.level) >= next!.level)
        || list.some((c) => c.served.has(f.level) && c.served.has(next!.level));
      ends.forEach((l, n) => { if (other || n > 0) gone.add(l); });
    }
    if (!gone.size) return;
    for (const l of gone) { marks[i].dropped.push(l.at); marks[i].rising.push(l.at); marks[i + 1]?.dropped.push(l.at); }
    f.links = links.filter((l) => !gone.has(l));
  });
  F.forEach((f, i) => {
    for (const l of f.links ?? []) {
      if (!isFlight(l)) continue;
      const c = ofLink(i, l);
      if (!c) continue;
      for (const j of [i, i + 1]) { const r = owner[j]?.get(c); if (r) kept.add(r); }
    }
  });
  F.forEach((f, i) => {
    const left = (f.links ?? []).filter(isFlight).map((l) => l.at);
    marks[i].rising = marks[i].rising.filter((q) => !left.some((k) => Math.hypot(k[0] - q[0], k[1] - q[1]) < 2.5));
    if (marks[i + 1]) marks[i + 1].falling = marks[i].rising.slice();
  });
  F.forEach((f, i) => {
    const like = f.rooms.find((r) => isCirculation(normKind(r.kind, host)) && r.finish)?.finish;
    const swap = new Set<InteriorRoom>();
    for (const [c, r] of owner[i]) {
      if (kept.has(r)) continue;
      const served = c.served.has(f.level), beside = [F[i - 1], F[i + 1]].some((q) => !!q && c.served.has(q.level));
      if (served || beside) swap.add(r);
    }
    if (swap.size) f.rooms = f.rooms.map((r) => (swap.has(r) ? { id: r.id, kind: 'corridor', polygon: r.polygon, ...(like && { finish: like }) } : r));
    if (marks[i].held.length || marks[i].low.length || marks[i].high.length || marks[i].dropped.length) markCored(f, marks[i]);
  });
}


export function carriesOn(spec: HeroSpec, core: StairCore, w: WalkStair) {
  if (w.level) return false;
  const served = core.levels.map((n) => floorOf(spec, n)), from = floorOf(spec, w.hop.at.level), to = w.hop.to.level;
  if (w.up ? from !== Math.max(...served) || to <= from : from !== Math.min(...served) || to >= from) return false;
  return off(core.outline, w.hop.at.at) < 1 || shared([w.well], [core.outline], []) > 0.5;
}

export function endCores(L: InteriorLayout, specs: HeroSpec[], met: readonly WalkStair[], owner: (w: WalkStair) => string) {
  for (const spec of specs) for (const core of coresOf(spec)) {
    const on = met.filter((w) => owner(w) === spec.id && carriesOn(spec, core, w));
    if (!on.length) continue;
    const served = new Set(core.levels.map((n) => floorOf(spec, n)));
    for (const f of L.floors) {
      const c = coredOf(f);
      if (!c || served.has(f.level)) continue;
      const here = on.filter((w) => {
        const from = floorOf(spec, w.hop.at.level), to = w.hop.to.level;
        return f.level >= Math.min(from, to) && f.level <= Math.max(from, to) && f.level !== from;
      });
      if (!here.length) continue;
      const arrives = here.filter((w) => w.hop.to.level === f.level);
      endCore(f, {
        outline: core.outline, ids: here.map((w) => w.hop.id), wells: here.map((w) => [w.well]), lands: arrives.map((w) => [landingOf(w)]), passes: !arrives.length,
        was: { held: c.held.includes(core.outline), low: c.low.includes(core.outline), high: c.high.includes(core.outline) },
      });
    }
  }
}

export const endedRooms = (f: InteriorFloor, specs: HeroSpec[]) => {
  const ends = endsOn(f);
  return new Set<HeroRoom>(ends.length ? specs.flatMap((s) => coresOf(s).filter((c) => ends.some((e) => e.outline === c.outline || JSON.stringify(e.outline) === JSON.stringify(c.outline))).flatMap((c) => c.rooms)) : []);
};

export const endedOn = (spec: HeroSpec, stairs: readonly WalkStair[], level: number) => new Set<HeroRoom>(coresOf(spec).filter((c) => {
  const served = c.levels.map((n) => floorOf(spec, n));
  return !served.includes(level) && stairs.some((w) => {
    const from = floorOf(spec, w.hop.at.level), to = w.hop.to.level;
    return carriesOn(spec, c, w) && level >= Math.min(from, to) && level <= Math.max(from, to);
  });
}).flatMap((c) => c.rooms));

export function endedAuthored(spec: HeroSpec, core: StairCore, w: WalkStair, authored: Authored[]): Authored[] {
  const served = new Set(core.levels.map((n) => floorOf(spec, n))), own = new Set(core.rooms.map((r) => r.room.polygon)), foot = w.hop.at.y;
  return authored.flatMap((a): Authored[] => {
    if (!served.has(a.level) || !(own.has(a.poly) || (a.stair && shared(a.poly, [core.outline], []) > 0.5 * polyArea(a.poly)))) return [a];
    if (a.top !== undefined) return [];
    if (w.up) return [{ ...a, hi: Math.min(a.hi, w.y) }];
    return a.lo < foot ? [{ ...a, lo: foot }, { ...a, poly: [w.well] }] : [a];
  });
}
