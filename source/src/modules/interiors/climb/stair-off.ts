import type { XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, nearestEdge } from '../geom.ts';
import { backThrough, gap, levelOf, roomIn, type HeroHop, type HeroLevel, type HeroRoom, type HeroSpec, type Place } from '../hero-spec.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { coreDoor, coresOf, doorShut } from './staircore-spec.ts';

const STAIR = /stair|steps|ramp/i;
const isStair = (r: HeroRoom) => STAIR.test(r.room.kind);
const isLift = (r: HeroRoom) => /elev|lift/i.test(r.room.kind);
const isHall = (spec: HeroSpec, r: HeroRoom) => !isStair(r) && (isCirculation(normKind(r.room.kind, spec.layout?.kind ?? '')) || /atrium|lounge|gallery|lobby|hall|vestibule|concourse/.test(r.room.kind));

export function stairAt(spec: HeroSpec, level: number, at: XZ): string | null {
  const l = levelOf(spec, level), r = l && roomIn(l, at[0], at[1], l.y);
  if (r && isLift(r)) return null;
  const c = coresOf(spec).find((q) => q.levels.includes(level) && inPoly(q.outline, at[0], at[1]));
  if (c) return c.id;
  if (r && isStair(r)) return r.room.id;
  for (const k of spec.stairs) {
    if (!k.well || level < Math.min(k.at.level, k.to.level) || level > Math.max(k.at.level, k.to.level)) continue;
    if (inPoly(k.well, at[0], at[1])) return `stair ${k.at.level} to ${k.to.level}`;
  }
  return null;
}

export const liftMayLand = (spec: HeroSpec, level: number, at: XZ) => !stairAt(spec, level, at);

const END = 0.8;

export function atStairEnd(spec: HeroSpec, level: number, at: XZ) {
  const l = levelOf(spec, level), r = l && roomIn(l, at[0], at[1], l.y);
  if (r && isLift(r)) return false;
  const near = (p: Place, d: number) => p.level === level && gap(p.at, at) < d;
  if (spec.hops.some((k) => k.kind === 'elevator' && k.at.level !== k.to.level && (near(k.at, 1.2) || near(k.to, 1.2)))) return false;
  return spec.stairs.some((k) => near(k.at, END) || near(k.to, END))
    || spec.hops.some((k) => k.kind === 'stairs' && k.at.level !== k.to.level && near(k.at, END));
}

export const liftClear = (spec: HeroSpec, level: number, at: XZ) => liftMayLand(spec, level, at) && !atStairEnd(spec, level, at);

export function offStairs(spec: HeroSpec, l: HeroLevel, at: XZ, skip: (k: HeroHop) => boolean = () => false): Place | null {
  let best: Place | null = null, low = Infinity;
  const offer = (p: Place, cost: number) => { if (cost < low && liftClear(spec, l.level, p.at)) { low = cost; best = p; } };
  for (const k of spec.hops) {
    if (!k.leave || skip(k) || doorShut(k) || coreDoor(k) || k.at.level !== l.level || k.kind !== 'door') continue;
    const to = backThrough(k);
    offer(to, gap(to.at, at) - 2);
  }
  for (const r of l.rooms) {
    if (isStair(r) || r.room.kind === 'void' || r.room.kind === 'reserved') continue;
    const P = r.room.polygon, more = isLift(r) || isHall(spec, r) ? 0 : 6;
    if (inPoly(P, at[0], at[1])) offer({ at, y: r.spot.y, yaw: r.spot.yaw, level: l.level }, more);
    const e = nearestEdge(P, at[0], at[1]), d = gap([e.x, e.z], at), ux = (e.x - at[0]) / (d || 1), uz = (e.z - at[1]) / (d || 1);
    for (const t of [1, 1.6, 0.6]) {
      const q: XZ = [e.x + ux * t, e.z + uz * t];
      if (roomIn(l, q[0], q[1], r.spot.y) !== r || edgeDist(P, q[0], q[1]) < 0.4 || !liftMayLand(spec, l.level, q)) continue;
      offer({ at: q, y: r.spot.y, yaw: Math.atan2(-ux, -uz), level: l.level }, d + t + more);
      break;
    }
    offer(r.spot, gap(r.spot.at, at) + more + 1);
  }
  return best;
}
