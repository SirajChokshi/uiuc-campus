
import { Vector3 } from 'three/webgpu';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { cabDoor } from '../../characters/animcarinb/cab.ts';
import type { Seated } from '../../characters/cabinfit/fit.ts';
import type { CabinSpace } from '../../characters/cabinfit/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../api.ts';
import type { JackView, Style } from '../carin/api.ts';
import { alsoHauls, haulSpeed } from '../carin/cover.ts';
import { jacking, keptPlan, showJack } from '../carin/state.ts';
import type { DoorGrip } from '../dooranim/api.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import { wasStaged } from '../entry-after/scene.ts';
import { wayUp } from '../entry-cover/reach.ts';
import { spot, upness } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { footingOf, type Footing } from './cab.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

type P2 = { x: number; z: number };
type P3 = { x: number; y: number; z: number };
type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;
type Grip = Leaf['grips'][number];
interface Way { readonly phase: string; readonly side: number; readonly progress: number; readonly outside: P3; readonly at: P3 }
type Planner = { seq: unknown };
type Thief = PlayerService & { boarding?: 'enter' | 'exit' | null; climbAt?: number; climbSide?: number; wayTo?(): Planner | null };
interface Climb { c: Character; t: number; dur: number; door: { at: V3; lx: number; lz: number }; clip: string | null; rate: number; back?: unknown }
interface Driver { of: Car; a: { position: V3 } | null; climb: Climb | null }

const HIGHEST = 2.3;
const BUDGET = 6.5;
const GRIP = 1.0;
export const HANDOVER = 0.28;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;

export interface Times { open: number; wide: number; grab: number; hold: number; down: number; land: number; free: number; done: number }
const HAUL: Times = { open: 0.3, wide: 0.55, grab: 0.62, hold: 0.7, down: 0.72, land: 1.28, free: 1.55, done: 2.0 };
const YIELD: Times = { open: 0.3, wide: 0.55, grab: 0.6, hold: 0.7, down: 0.68, land: 1.6, free: 1.85, done: 2.3 };

export interface Takeover {
  ctx: Ctx; v: Car; d: Driver; k: Climb; leaf: Leaf; p: DoorPlan; side: number;
  forced: boolean; T: Times; foot: Footing;
  afoot: boolean;
  seat: P3; ground: number;
  post: P2; touch: P2; land: P2; landY: number;
  view: JackView;
  t: number; t0: number; going: boolean; over: boolean; left: boolean;
  back: number;
  way: Way | null;
  grip: DoorGrip | null; mine: Grip | undefined; theirs: { g: Grip; follow: () => number } | null;
  fit: Seated | null; space: CabinSpace | null;
  from: { x: number; z: number; yaw: number } | null;
  stance: { x: number; y: number; z: number; yaw: number; feet: P3[]; turn: number[] } | null;
  hold: Vector3; held: boolean;
  planner: Planner | null;
}

let now: Takeover | null = null;
export const takeover = () => now;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const thiefOf = (ctx: Ctx) => ctx.services.player as Thief | undefined;

export function highCab(v: Car): Leaf | null {
  if (v.kind !== 'truck' || v.spec.emergency || v.trailer || alsoHauls(v)) return null;
  const s = v.cabin?.seats[0];
  if (!s || s.yaw || s.rear || s.at.y > HIGHEST || Math.abs(s.at.x) < 0.2) return null;
  if (v.size.z >= 7 && !cabDoor(v)) return null;
  const l = v.doors.of(s.at);
  return l && !l.plan.slide && l.plan.side === Math.sign(s.at.x) && Math.abs(l.plan.seat[2] - s.at.z) < 0.6 ? l : null;
}

function clear(ctx: Ctx, v: Car, a: P2, b: P2, y: number, more: number) {
  const A = spot(v, a.x, 0, a.z), B = spot(v, b.x, 0, b.z), dx = B.x - A.x, dz = B.z - A.z, n = Math.hypot(dx, dz);
  return n < 0.01 || !ctx.physics.raycast({ x: A.x, y, z: A.z }, { x: dx / n, y: 0, z: dz / n }, n + more, SOLID, v.body ?? undefined);
}
function floor(ctx: Ctx, v: Car, q: P2) {
  const w = spot(v, q.x, 0, q.z);
  if (ctx.geo.buildingAt(w.x, w.z)) return null;
  const y = ctx.physics.raycast({ x: w.x, y: v.position.y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static)?.point.y ?? v.position.y;
  return Math.abs(y - v.position.y) < 0.5 ? y : null;
}
const room = (ctx: Ctx, v: Car, from: P2, at: P2, y: number) => clear(ctx, v, from, at, y + 1, 0.35) && clear(ctx, v, from, at, y + 0.5, 0.3);

const ENDS: readonly (readonly [number, number])[] = [[1.25, -0.15], [1.1, 0.15], [1.15, -0.5], [0.85, -0.2], [0.7, -0.7], [0.45, -1.0]];

interface Due { v: Car; leaf: Leaf; foot: Footing; touch: P2; post: P2; land: P2; y: number; landY: number; planner: Planner | null }
let due: Due | null = null;

function plan(ctx: Ctx, v: Car, by: V3, taken: string | undefined): Due | null {
  const leaf = taken ? highCab(v) : null, P = thiefOf(ctx);
  if (!leaf || leaf.side !== taken || !P?.character || P.boarding === undefined || Math.abs(v.speed) > haulSpeed(v) || upness(v) < 0.9 || v.depth) return null;
  const C = ctx.services.characters;
  if (!C?.clipInfo?.('car_enter')?.door || !C.clipInfo('car_exit')) return null;
  const p = leaf.plan, sd = p.side, s = v.cabin!.seats[0].at;
  if (wayUp(ctx, v, by)?.side !== sd) return null;
  const foot = footingOf(v, p, s.y), edge = { x: sd * (p.x + 0.15), z: s.z };
  const touch = { x: sd * (Math.max(p.x, foot.stands ? foot.o : foot.under) + 0.6), z: clamp(s.z + 0.05, p.z0 + 0.5, p.z1 - 0.1) };
  const post = { x: sd * (foot.flank + 0.45), z: Math.max(p.z1 + 0.6, touch.z + 1.0) };
  const y = floor(ctx, v, touch);
  if (y === null || floor(ctx, v, post) === null || !room(ctx, v, edge, touch, y) || !room(ctx, v, touch, post, y)) return null;
  for (const [o, b] of ENDS) {
    const land = { x: touch.x + sd * o, z: touch.z + b }, ly = floor(ctx, v, land);
    if (ly === null || Math.abs(ly - y) > 0.35 || !room(ctx, v, touch, land, ly)) continue;
    if (!clear(ctx, v, land, { x: land.x, z: land.z + 0.3 }, ly + 1, 0) || !clear(ctx, v, land, { x: land.x, z: land.z - 0.3 }, ly + 1, 0)) continue;
    return { v, leaf, foot, touch, post, land, y, landY: ly, planner: P.wayTo?.() ?? null };
  }
  return null;
}

export function truckSide(ctx: Ctx, v: Car, by: V3, taken: string | undefined, or: number) {
  if (coverTheftOff()) { due = null; return or; }
  due = v.kind === 'truck' ? plan(ctx, v, by, taken) : null;
  return due ? due.leaf.plan.side : or;
}
export const truckRoom = (v: Car, side: number) => (due?.v === v && due.leaf.plan.side === side ? due.y : null);

function shown(q: Takeover) {
  const T = q.T, t = q.t;
  if (!q.going) return 0;
  if (q.left) return 3.4;
  const map = (a: number, b: number, c: number, d: number) => c + ((d - c) * clamp((t - a) / (b - a)));
  if (t < T.open) return map(0, T.open, 0.001, 0.06);
  if (t < T.grab) return map(T.open, T.grab, 0.06, 0.42);
  if (t < T.hold) return map(T.grab, T.hold, 0.42, 0.505);
  if (t < T.land) return map(T.hold, T.land, 0.505, 0.95);
  if (t < T.done) return map(T.land, T.done, 0.95, 1.8);
  return q.d.a && q.back >= HANDOVER && thiefOf(q.ctx)?.boarding !== 'enter' ? 2.4 : 1.8;
}

function doorAt(q: Takeover) {
  if (q.over) return 2;
  if (!q.going || q.t < q.T.open) return -1;
  if (q.t < q.T.wide) return 0.25 * ((q.t - q.T.open) / (q.T.wide - q.T.open));
  if (q.back >= 0 && q.theirs && (q.theirs.g.over || (q.way?.progress ?? 1) > 0.3)) return 2;
  if (q.left && (q.d.a || q.t >= q.T.land)) return 2;
  return 0.5;
}

export function truckUp(ctx: Ctx, d: Driver, angry: boolean) {
  if (coverTheftOff()) { due = null; return; }
  const D = due, v = d.of, k = d.climb;
  due = null;
  if (!D || D.v !== v || !k?.clip || k.t < 0 || k.back || Math.sign(k.door.lx) !== D.leaf.plan.side) return;
  end();
  const p = D.leaf.plan, s = v.cabin!.seats[0].at;
  const asked = keptPlan(v) ?? { temper: angry ? 'bold' as const : 'timid' as const, style: 'haul' as Style, struggle: 0, angry };
  const afoot = !D.foot.stands;
  const style: Style = afoot || asked.style === 'yield' || asked.style === 'scramble' ? 'yield' : 'haul', forced = style === 'haul';
  const T = forced ? HAUL : YIELD, exit = ctx.services.characters!.clipInfo!(k.clip as 'car_exit')!;
  k.door.lx = D.land.x; k.door.lz = D.land.z; k.door.at = { ...spot(v, D.land.x, 0, D.land.z), y: D.landY };
  k.dur = T.done; k.rate = exit.duration / k.dur;
  const q: Takeover = {
    ctx, v, d, k, leaf: D.leaf, p, side: p.side, forced, afoot, T, foot: D.foot,
    seat: { x: s.x, y: s.y, z: s.z }, ground: D.y - v.position.y, post: D.post, touch: D.touch, land: D.land, landY: D.landY - v.position.y,
    view: null!, t: 0, t0: ctx.time, going: false, over: false, left: false, back: -1, way: null,
    grip: null, mine: undefined, theirs: null, fit: null, space: null, from: null, stance: null, hold: new Vector3(), held: false, planner: D.planner,
  };
  q.view = { ctx, v, plan: { ...asked, style, struggle: forced ? Math.min(GRIP, asked.struggle) : 0 }, side: p.side, haul: true, get t() { return shown(q); }, driver: k.door.at, rate: 1, struggle: 0, sway: 0, held: 0 };
  for (const g of D.leaf.grips) if (g.body === k.c.object) g.over = true;
  const door = () => doorAt(q);
  q.grip = v.doors.use(D.leaf.seat, { entering: true, seconds: 1, clip: false, sound: false, progress: door });
  q.mine = D.leaf.grips.find((g) => g.progress === door);
  now = q; showJack(q.view);
}

function end() {
  const q = now;
  if (!q) return;
  now = null; q.over = true;
  if (jacking() === q.view) showJack(null);
  q.grip?.release();
  if (q.theirs && !q.theirs.g.over) q.theirs.g.progress = q.theirs.follow;
  if (q.d.climb === q.k && !q.d.a) q.k.t = q.k.dur;
}

function mind(q: Takeover) {
  if (q.theirs) return;
  const g = q.leaf.grips.find((g) => g !== q.mine && !g.body && !g.over && g.progress);
  if (!g) return;
  const follow = g.progress!;
  q.theirs = { g, follow };
  g.progress = () => (q.back < 0 && !q.over ? -1 : follow());
}

export function stepTruck(dt: number) {
  const q = now;
  if (!q) return;
  const { ctx, v, d, k, view, T } = q, P = thiefOf(ctx)!, age = ctx.time - q.t0;
  if (!v.alive || age > BUDGET + 4 || (d.climb !== k && !d.a)) { end(); return; }
  if (jacking() !== view && !q.left && q.back < 0) q.left = true;
  wasStaged(v);
  if (!q.way) {
    const w = q.planner?.seq as Way | null | undefined;
    if (w && w.side === q.side && P.vehicle === v) q.way = w;
  }
  if (P.vehicle !== v || P.boarding !== 'enter' || P.climbSide !== q.side) {
    if (q.back < 0) q.left = true;
    else if (P.vehicle !== v) q.left = true;
  }
  mind(q);
  if (q.left) {
    if (!q.going) { q.going = true; q.forced = false; q.T = YIELD; q.t = YIELD.open; k.dur = YIELD.done; }
    q.t = Math.min(q.T.done, q.t + dt * 2);
    k.t = q.t;
    if (d.climb === k && !d.a) k.c.update(dt * 2 * k.rate);
    if (d.a) end();
    return;
  }
  if (!q.going) {
    if ((P.climbAt ?? 0) < 0 && age < 2) { const c = k.c as { owed?: number }; if (typeof c.owed === 'number') c.owed = Math.min(0.5, c.owed + dt); return; }
    q.going = true;
  }
  if (age > BUDGET) { q.t = T.done; if (q.back < 0) q.back = HANDOVER; }
  const r = view.rate, gas = Math.abs(ctx.input?.axis?.('back', 'forward') ?? 0) > 0.1;
  const pace = q.t < T.land ? r : r > 2.4 ? r : gas ? 1.35 : 1;
  if (q.t < T.done) {
    const next = q.t + dt * pace;
    q.t = q.forced && view.plan.struggle > 0 && q.t < T.hold && next > T.hold ? T.hold : Math.min(T.done, next);
  }
  k.t = q.t >= T.done ? k.dur : Math.max(1e-4, q.t);
  if (d.climb === k && !d.a) k.c.update(dt * k.rate);
  if (q.back < 0) { if (q.t >= T.free) q.back = 0; }
  else q.back += dt;
  if (shown(q) >= 2.4 || (d.a && q.back >= HANDOVER && jacking() !== view)) end();
}

export function truckPace(d: Driver, speed: number) {
  const q = now;
  if (!q || q.d !== d) return speed;
  return q.k.t >= q.k.dur ? speed : NaN;
}

export function truckYaw(d: Driver, yaw: number) {
  const q = now;
  return q && q.d === d ? yaw + homeYaw(q) : yaw;
}
export const homeYaw = (q: Takeover) => Math.atan2(-(q.seat.x - q.land.x), -(q.seat.z - q.land.z));

export function truckClimb(v: Vehicle, s: Way, rate: number) {
  const q = now;
  if (!q || (q.v as Vehicle) !== v) return rate;
  q.way = s;
  return q.back < 0 && !q.left ? 0 : 1;
}
