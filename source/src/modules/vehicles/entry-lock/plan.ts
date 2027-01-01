import { wrapAngle } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import { pathLength, roundCar, rounded, type P2 } from '../../player/interact/climb.ts';
import type { Vehicle } from '../api.ts';
import { keptWay } from '../carin/state.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { fitsCar, fitsDoor, inReach } from './fits.ts';
import { wearOf, type Wear } from './wear.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

export type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;
interface Footing { floorAt(x: number, top: number, z: number, depth: number): { y: number } | null; free(x: number, y: number, z: number): boolean }
interface Planner { survey?(v: Vehicle, from: V3, over: boolean): P2[] | null }
export type Thief = PlayerService & {
  sidestep?(p: V3): void; body?: Footing; wayTo?(): Planner | null;
  boarding?: 'enter' | 'exit' | null; climbAt?: number; climbSide?: number;
};

export interface Placed { v: Car; path: V3[]; len: number; face: number; side: number; handle?: V3 }

export interface Stand {
  leaf: Leaf; side: number; across: boolean; wear: Wear;
  work: P2; end: P2;
  ground: number; yaw: number;
}

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const SPOTS = [[0.46, 0.2], [0.42, 0.12], [0.52, 0.28], [0.4, 0.3], [0.6, 0.2]] as const;
const CARRY = 0.9;
const TURNED = 0.4;

function open(ctx: Ctx, a: V3, b: V3) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return true;
  const dir = { x: dx / d, y: 0, z: dz / d };
  return !ctx.physics.raycast({ x: a.x, y: a.y + 1, z: a.z }, dir, d, SOLID) && !ctx.physics.raycast({ x: a.x, y: a.y + 0.5, z: a.z }, dir, d, SOLID);
}

export function leafOn(v: Car, side: number): Leaf | null {
  const d = v.doors?.of?.({ x: side * Math.max(0.3, Math.abs(v.seat.x)), z: v.seat.z });
  return d && d.plan && d.plan.side === side && !d.row && !d.plan.slide ? d : null;
}

export const stance = (side: number) => side * (Math.PI / 2 - TURNED);

export function planStand(ctx: Ctx, j: Placed): Stand | null {
  if (coverTheftOff()) return null;
  const P = ctx.services.player as Thief, { v } = j, body = P.body, doors = P.wayTo?.();
  if (!body || !P.sidestep || !doors?.survey || !fitsCar(v)) return null;
  const p = { x: P.position.x, y: P.position.y, z: P.position.z };
  const x0 = v.cabin?.seats[0]?.at.x ?? v.seat.x, own = x0 > 0.2 ? 1 : -1;
  for (const over of keptWay(v)?.across ? [true, false] : [false, true]) {
    const route = doors.survey(v, p, over);
    if (!route?.length) continue;
    const side = over ? -own : own, leaf = leafOn(v, side);
    if (!leaf) return null;
    const world = (q: P2, y = p.y): V3 => ({ ...spot(v, q.x, 0, q.z), y });
    const floor = (q: P2) => { const w = world(q); return body.floorAt(w.x, p.y + 0.6, w.z, 1.4)?.y ?? null; };
    const end = { x: route[route.length - 1].x, z: route[route.length - 1].z }, y1 = floor(end) ?? p.y;
    if (!fitsDoor(v, leaf, y1 - v.position.y)) return null;
    const wear = wearOf(ctx, v, side), H = leaf.handle, out = Math.max(Math.abs(H.x), leaf.plan.x);
    let work = end, y = y1;
    for (const [gap, back] of SPOTS) {
      const q = { x: side * (out + gap), z: H.z + back };
      if (Math.hypot(q.x - end.x, q.z - end.z) > CARRY) continue;
      const f = floor(q), w = world(q);
      if (f === null || Math.abs(f - y1) > 0.25 || !body.free(w.x, f, w.z) || !open(ctx, world(q, f), world(end, f))) continue;
      work = q; y = f; break;
    }
    const [lx, lz] = frame(v, p.x, p.z), here = { x: lx, z: lz };
    const clear = (r: P2[]) => r.every((q, i) => !i || open(ctx, world(r[i - 1]), world(q)));
    let way: P2[] = [...route.slice(0, -1), work];
    if (work !== end && !clear(way)) {
      const other = roundCar(here, work, v.spec.w / 2, v.spec.l / 2).find(clear);
      if (other) way = other; else { work = end; y = y1; way = [...route]; }
    }
    if (work === end && !inReach(leaf, end)) return null;
    const bend = way.length > 2 ? rounded(way) : way;
    if (bend !== way && clear(bend)) way = bend;
    j.path = way.map((q) => world(q, y)); j.path[0] = p;
    if (j.path.length < 2) j.path.push(world(work, y));
    j.len = pathLength(j.path); j.side = side;
    j.handle = spot(v, H.x, H.y, H.z);
    const yaw = stance(side);
    j.face = wrapAngle(v.yaw + yaw);
    return { leaf, side, across: over, wear, work, end, ground: y - v.position.y, yaw };
  }
  return null;
}
