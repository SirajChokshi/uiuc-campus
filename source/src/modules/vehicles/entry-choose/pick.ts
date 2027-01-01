import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { canShove } from '../../characters/climb/jack/jack.ts';
import type { PlayerService } from '../../player/api.ts';
import { pathLength, roundCar, type P2 } from '../../player/interact/climb.ts';
import type { DoorSide, Vehicle } from '../api.ts';
import { besideDriver } from '../bugseat/passengers.ts';
import { manned } from '../bugseat/shaken.ts';
import type { Cabin, CabinSeat } from '../cabinfit/api.ts';
import type { WayIn } from '../carin/api.ts';
import { haulSpeed } from '../carin/cover.ts';
import type { VehicleDoor } from '../dooranim/api.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { backInBy } from './again.ts';
import { leavingAt } from './leaving.ts';
import { borrowable } from '../peaceful-borrow-keep/keep.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;

const CLOSE = { out: 1.6, ahead: 0.5, behind: 1.1, walk: 2.4 };
const AT = { out: 1.4, ahead: 0.4, behind: 0.9, walk: 1.45 };
const SAVES = 3.5;
const ROLLING = 1.5;

interface Footing { floorAt(x: number, top: number, z: number, depth: number): { y: number } | null; free(x: number, y: number, z: number): boolean }
interface Surveyor { survey?(v: Vehicle, from: V3, over: boolean): P2[] | null }
type Walker = PlayerService & { wayTo?(): Surveyor | null; body?: Footing };
type Claims = Cabin & { claimed?: Iterable<{ seat: CabinSeat | null }> };

const nameOf = (side: number): DoorSide => (side > 0 ? 'right' : 'left');

function frontDoor(v: Vehicle, side: number): VehicleDoor | null {
  const d = v.doors?.near(side * Math.max(0.3, Math.abs(v.seat!.x)), v.seat!.z);
  return d && !d.row && d.side === nameOf(side) && v.doorHinged?.[d.side] ? d : null;
}

function emptyBeside(v: Car, cabin: Claims, other: CabinSeat) {
  if (cabin.partner || cabin.boarding.length || besideDriver(v)) return false;
  const free = cabin.pick('companion');
  if (!free || free.index > other.index) return false;
  const front = (s: CabinSeat | null) => !!s && s.index > 0 && !s.rear;
  for (const c of cabin.claimed ?? []) if (front(c.seat)) return false;
  return !v.object.children.some((o) => o.name === 'character' && o !== v.rider?.object && o.visible
    && cabin.seats.some((s) => front(s) && Math.hypot(o.position.x - s.at.x, o.position.z - s.at.z) < 0.35));
}

function open(ctx: Ctx, a: V3, b: V3, up: number) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  return d < 0.05 || !ctx.physics.raycast({ x: a.x, y: a.y + up, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d, SOLID);
}

function breaksIn(ctx: Ctx, v: Car, body: Footing | undefined, from: V3, here: P2, side: number) {
  const d = v.doors.near(side * 0.4, v.seat.z);
  if (!body || !d || d.side !== nameOf(side)) return false;
  const hw = v.spec.w / 2, out = Math.max(Math.abs(d.handle.x), hw - 0.1);
  const world = (p: P2) => ({ ...spot(v, p.x, 0, p.z), y: from.y });
  for (const gap of [0.5, 0.4, 0.65]) {
    const to = { x: side * (out + gap), z: d.handle.z + 0.05 }, w = world(to), f = body.floorAt(w.x, from.y + 0.6, w.z, 1.3);
    if (!f || !body.free(w.x, f.y, w.z)) continue;
    const r = roundCar(here, to, hw, v.spec.l / 2).find((q) => q.every((p, i) => !i || (open(ctx, world(q[i - 1]), world(p), 1) && open(ctx, world(q[i - 1]), world(p), 0.5))));
    return !!r && pathLength(r) <= 12;
  }
  return false;
}

export function pickWay(ctx: Ctx, v: Vehicle, from: V3): WayIn | null {
  if (!coverMayWalk(v)) return null;
  const P = ctx?.services?.player as Walker | undefined, car = v as Car;
  const again = backInBy(v);
  if (again) return { side: again, across: true };
  if (!P?.wayTo || P.mode !== 'foot' || P.grounded === false || !v.seat || !v.doors || !ctx.physics || car.spec?.two || v.kind === 'bus') return null;
  const cabin = v.cabin, d = cabin?.seats[0];
  if (!cabin || !d || d.yaw || Math.abs(d.at.x) < 0.2) return null;
  const own = Math.sign(d.at.x), far = -own, [x, z] = frame(v, from.x, from.z), hw = v.size.x / 2, hl = v.size.z / 2;
  const taken = !coverTheftOff() && !v.unoccupied && manned(car), reach = taken ? AT : CLOSE;
  if (Math.abs(v.speed) > (taken ? haulSpeed(car) : ROLLING)) return null;
  const off = x * far - hw;
  if (off < -0.1 || off > reach.out || Math.abs(z) > hl - 0.3) return null;
  const other = cabin.seats.find((s) => s.index > 0 && !s.rear && !s.yaw && s.at.x * own < -0.2 && Math.abs(s.at.z - d.at.z) < 0.4);
  if (!other || other.door?.own === false || other.side !== nameOf(far)) return null;
  const door = frontDoor(v, far);
  if (!door || Math.abs(door.seat.z - other.at.z) > 0.6) return null;
  if (z < door.center.z - door.length / 2 - reach.ahead || z > door.center.z + door.length / 2 + reach.behind) return null;
  if (v.doors.busy || !emptyBeside(car, cabin, other)) return null;
  if (taken) {
    if (v.kind === 'police' || !canShove(ctx, car, from, (side) => leavingAt(ctx, car, side, from))) return null;
  }
  const doors = P.wayTo(), across = doors?.survey?.(v, from, true);
  if (!across) return null;
  const near = pathLength(across);
  if (near > reach.walk) return null;
  if (taken) return { side: far, across: true };
  const round = doors!.survey!(v, from, false), long = round ? pathLength(round) : Infinity;
  if (long - near < SAVES) return null;
  if (car.owner === 'vehicles' && car.spot && !borrowable(car) && !breaksIn(ctx, car, P.body, from, { x, z }, far)) return null;
  return { side: far, across: true };
}
