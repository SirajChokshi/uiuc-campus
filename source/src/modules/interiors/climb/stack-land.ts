import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { edgeDist, inPoly, nearestEdge } from '../geom.ts';
import { backThrough, gap, levelOf, roomIn, type HeroHop, type HeroLevel, type HeroRoom, type HeroSpec, type Place } from '../hero-spec.ts';
import { offStair } from '../hero-stairs.ts';
import { handover, type Handover, type Ride } from '../int-interiors/way-down.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { nearestFloor } from '../prepare.ts';
import { fitNow, fittedOf, isHeld, liftOn } from './beside-plan.ts';
import { generatedCore, ownLift } from './stack-wells.ts';
import { doorShut, inCore } from './staircore-spec.ts';
import { atStairEnd, liftClear, liftMayLand, offStairs } from './stair-off.ts';
import { coredOf } from './staircore-plan.ts';

const SHAFT = 2.5, OWN = 8, NEAR = 15;
const STAIR = /stair|steps|ramp/i;
const roomAt: (l: HeroLevel, x: number, z: number, y?: number) => HeroRoom | null = roomIn;
interface Hosted { spec: HeroSpec; broken: boolean }
const alike = (k: string) => (k === 'elevator' ? 'elevator' : 'stairs');

function goesOn(L: InteriorLayout, f: InteriorFloor, at: XZ, kind: string) {
  const m = fittedOf(f);
  if (m && kind === 'elevator' && liftOn(f, at) !== at) return true;
  if (!m || isHeld(m, at[0], at[1])) return false;
  const i = L.floors.indexOf(f), on = (g: InteriorFloor | undefined) => (g?.links ?? []).some((k) => k?.at && alike(k.kind) === kind && gap(k.at, at) < SHAFT);
  return on(f) || on(L.floors[i - 1]) || (kind === 'elevator' && generatedCore(L, f, at, kind));
}

const isStair = (r: HeroRoom) => STAIR.test(r.room.kind);
const hall = (spec: HeroSpec, r: HeroRoom) => !isStair(r) && (isCirculation(normKind(r.room.kind, spec.layout.kind)) || (/atrium|lounge|gallery|lobby|hall|vestibule|concourse/.test(r.room.kind) && !/lecture|class|dining/.test(r.room.kind)));

function ownNear(spec: HeroSpec, l: HeroLevel, at: XZ, kind: string) {
  if (kind === 'elevator') return ownLift(spec, l.level, at);
  return spec.stairs.some((k) => (k.at.level === l.level || k.to.level === l.level) && offStair(spec, k, at[0], at[1]) < 3)
    || spec.hops.some((k) => (k.kind === 'stairs' || k.kind === 'ramp') && k.at.level === l.level && k.to.level !== l.level && gap(k.at.at, at) < OWN);
}

function inShaft(spec: HeroSpec, l: HeroLevel, p: XZ) {
  const r = roomAt(l, p[0], p[1], l.y);
  return (!!r && isStair(r)) || spec.stairs.some((k) => (k.at.level === l.level || k.to.level === l.level) && !!k.well && inPoly(k.well, p[0], p[1]));
}

function besideShaft(spec: HeroSpec, l: HeroLevel, at: XZ, kind: string, skip: (k: HeroHop) => boolean): Place | null {
  let best: Place | null = null, low = Infinity;
  const offer = (p: Place, cost: number) => { if (cost < low) { low = cost; best = p; } };
  for (const k of spec.hops) {
    if (!k.leave || skip(k) || doorShut(k) || k.at.level !== l.level || k.to.level !== l.level) continue;
    const d = gap(k.at.at, at);
    if (d > 20) continue;
    const named = kind === 'elevator' && /elevator|lift/i.test(k.label);
    const to = backThrough(k);
    if (!inShaft(spec, l, to.at)) offer(to, d - (named ? 15 : 3));
  }
  for (const r of l.rooms) {
    if (!hall(spec, r) || inShaft(spec, l, r.spot.at)) continue;
    const P = r.room.polygon;
    if (inPoly(P, at[0], at[1])) {
      if (!inShaft(spec, l, at)) { offer({ at, y: r.spot.y, yaw: r.spot.yaw, level: l.level }, 0); continue; }
      for (let d = 1; d <= 8; d += 0.5) for (let n = 0; n < 16; n++) {
        const ux = Math.cos(n * Math.PI / 8), uz = Math.sin(n * Math.PI / 8), q: XZ = [at[0] + ux * d, at[1] + uz * d];
        if (roomAt(l, q[0], q[1], r.spot.y) !== r || edgeDist(P, q[0], q[1]) < 0.5 || inShaft(spec, l, q) || inShaft(spec, l, [q[0] - ux * 0.6, q[1] - uz * 0.6])) continue;
        offer({ at: q, y: r.spot.y, yaw: Math.atan2(-ux, -uz), level: l.level }, d + 1);
      }
      offer(r.spot, gap(r.spot.at, at) + 4);
      continue;
    }
    const e = nearestEdge(P, at[0], at[1]), d = edgeDist(P, at[0], at[1]);
    const ux = (e.x - at[0]) / (d || 1), uz = (e.z - at[1]) / (d || 1);
    for (const t of [1.2, 0.8, 2]) {
      const q: XZ = [e.x + ux * t, e.z + uz * t];
      if (roomAt(l, q[0], q[1], r.spot.y) !== r || edgeDist(P, q[0], q[1]) < 0.5 || inShaft(spec, l, q)) continue;
      offer({ at: q, y: r.spot.y, yaw: Math.atan2(-ux, -uz), level: l.level }, d + 1);
      break;
    }
    offer(r.spot, gap(r.spot.at, at) + 4);
  }
  return best;
}

export function loneLift(L: InteriorLayout, f: InteriorFloor, at: XZ) {
  fitNow(f);
  return !!fittedOf(f)?.lone && generatedCore(L, f, at, 'elevator');
}

export function rideEnd<H extends Hosted>(hosts: readonly H[], L: InteriorLayout, from: number, f: InteriorFloor, ride: Ride, skip: (k: HeroHop) => boolean = () => false): Handover<H> | null {
  const w = endOf(hosts, L, from, f, ride, skip);
  if (!w || ride.kind !== 'elevator' || w.h.spec.id.startsWith('int_sc_')) return w;
  const spec = w.h.spec, l = levelOf(spec, w.to.level);
  if (!l) return w;
  const own = spec.hops.filter((k) => k.kind === 'elevator' && !skip(k) && !doorShut(k) && k.at.level === l.level && k.to.level !== l.level);
  const ownNearBy = ownLift(spec, l.level, ride.at) || own.some((k) => k.leave && Math.min(gap(k.at.at, ride.at), gap(k.to.at, ride.at)) < NEAR);
  if (spec.partial && !ownNearBy && inCore(spec, ride.at)) {
    fitNow(f);
    if (coredOf(f)?.doors.length && liftBeside(L, f, ride.at)) return null;
  }
  if (liftMayLand(spec, l.level, w.to.at) && !atStairEnd(spec, l.level, w.to.at)) return w;
  if (ownNearBy) {
    const k = own.map((q) => (q.leave ? backThrough(q) : q.at)).filter((p) => liftClear(spec, l.level, p.at)).sort((p, q) => gap(p.at, ride.at) - gap(q.at, ride.at))[0];
    if (k && gap(k.at, ride.at) < NEAR) return { h: w.h, to: k };
  }
  if (spec.partial) {
    fitNow(f);
    if (goesOn(L, f, ride.at, 'elevator') && spec.hops.some((k) => k.leave && !doorShut(k) && nearestFloor(L, k.to.level) === f)) return null;
  }
  const to = offStairs(spec, l, ride.at, skip);
  return to ? { h: w.h, to } : w;
}

function liftBeside(L: InteriorLayout, f: InteriorFloor, at: XZ) {
  const i = L.floors.indexOf(f);
  return [f, L.floors[i - 1]].some((g) => (g?.links ?? []).some((k) => k?.kind === 'elevator' && !!k.at && gap(liftOn(f, k.at), at) < NEAR));
}

function endOf<H extends Hosted>(hosts: readonly H[], L: InteriorLayout, from: number, f: InteriorFloor, ride: Ride, skip: (k: HeroHop) => boolean): Handover<H> | null {
  const w = handover(hosts, L, from, f, ride);
  if (!w || !w.h.spec.partial) return w;
  const spec = w.h.spec, l = levelOf(spec, w.to.level), kind = alike(ride.kind);
  if (!l) return w;
  const own = spec.hops.some((k) => k.leave && alike(k.kind) === kind && k.kind !== 'door' && k.at.level === l.level && k.to.level !== l.level && Math.min(gap(k.at.at, ride.at), gap(k.to.at, ride.at)) < NEAR);
  if (kind === 'elevator' && loneLift(L, f, ride.at)) return null;
  if (own || ownNear(spec, l, ride.at, kind)) {
    if (kind === 'elevator' || !inShaft(spec, l, w.to.at) || inCore(spec, w.to.at)) return w;
    const out = besideShaft(spec, l, w.to.at, kind, skip);
    return out && gap(out.at, w.to.at) < NEAR ? { h: w.h, to: out } : w;
  }
  fitNow(f);
  if (goesOn(L, f, ride.at, kind) && spec.hops.some((k) => k.leave && !doorShut(k) && nearestFloor(L, k.to.level) === f)) return null;
  const to = besideShaft(spec, l, ride.at, kind, skip);
  if (to) return { h: w.h, to };
  return w;
}
