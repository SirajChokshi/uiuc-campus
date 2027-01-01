import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../api.ts';
import type { JackView, Style } from '../carin/api.ts';
import { jackHolds, jacking, keepWay, keptWay } from '../carin/state.ts';
import { canPush } from '../carin/yieldpush.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

type P2 = { x: number; z: number };
interface Way { readonly side?: number; readonly progress: number; readonly phase?: string; readonly at?: P2 }
interface Planner { seq: Way | null; boardEither?(v: Vehicle, from: V3, yaw: number): boolean; survey?(v: Vehicle, from: V3, over: boolean): P2[] | null; end(): void }
type Walker = PlayerService & { wayTo?(): Planner | null; boarding?: 'enter' | 'exit' | null; climbAt?: number; climbSide?: number };

const STRIDE = 1.3;
const LONGEST = 1.4;
const EARLY = 0.15;
const PARK = 0.3;
const BUDGET = 6;

const walker = (ctx: Ctx) => ctx.services.player as Walker | undefined;
export const walksUp = (ctx: Ctx) => !!walker(ctx)?.wayTo;

interface Planned { v: Car; at: number; side: number; walk: number }
let planned: Planned | null = null;
let planner: Planner | null = null;

export const arrivedAt = (ctx: Ctx, v: Car, side: number | undefined) => { if (coverTheftOff()) return; planned = side ? { v, at: ctx.time, side, walk: 0 } : null; };

const walkTime = (d: number) => (d < 0.15 ? 0 : d < 1.68 ? Math.max(0.2, d / 4 + 0.08) : Math.min(1.3, Math.max(0.5, 0.5 + (d - 1.68) / 9)));

function survey(doors: Planner, v: Car, from: V3): { side: number; walk: number } | null {
  const own = Math.sign(v.cabin?.seats[0]?.at.x ?? -1) || -1;
  for (const over of keptWay(v)?.across ? [true, false] : [false, true]) {
    const r = doors.survey!(v, from, over);
    if (!r) continue;
    let d = 0;
    for (let i = 1; i < r.length; i++) d += Math.hypot(r[i].x - r[i - 1].x, r[i].z - r[i - 1].z);
    return { side: over ? -own : own, walk: walkTime(d) };
  }
  return null;
}

function tryOut(doors: Planner, P: Walker, v: Car, from: V3) {
  if (!doors.boardEither) return null;
  const shown = P.character.object.visible, ok = doors.boardEither(v, from, P.yaw);
  const w = ok ? { side: doors.seq!.side ?? 0, walk: Math.max(0, -doors.seq!.progress) } : null;
  if (ok) doors.end();
  P.character.object.visible = shown;
  return w;
}

export function wayUp(ctx: Ctx, v: Car, from: V3): Planned | null {
  if (coverTheftOff()) return null;
  if (planned?.v === v && planned.at === ctx.time) return planned.side ? planned : null;
  const P = walker(ctx), doors = P?.wayTo?.();
  planned = { v, at: ctx.time, side: 0, walk: 0 };
  if (!P || !doors) return null;
  planner = doors;
  const w = doors.survey ? survey(doors, v, from) : tryOut(doors, P, v, from);
  if (!w || !w.side || w.walk > LONGEST) return null;
  planned.side = w.side; planned.walk = w.walk;
  return planned;
}

export function takenSide<S extends string>(ctx: Ctx, v: Car, by: V3, taken: S | undefined): S | undefined {
  if (coverTheftOff()) return taken;
  if (!taken || !walksUp(ctx)) return taken;
  const own = taken === 'right' ? 1 : -1;
  if (keptWay(v)) {
    const w = keptWay(v)!.across ? wayUp(ctx, v, by) : null;
    if (!w || w.side === own) return taken;
    keepWay(v, null);
    return (w.side > 0 ? 'right' : 'left') as S;
  }
  if (!canPush(v, by)) return taken;
  const w = wayUp(ctx, v, by);
  if (!w || w.side === own) return taken;
  keepWay(v, { side: w.side, across: true });
  return (w.side > 0 ? 'right' : 'left') as S;
}

export const comesUp = (ctx: Ctx, v: Car, by: V3, side: number) => !coverTheftOff() && walksUp(ctx) && wayUp(ctx, v, by)?.side === side;

const near = (p: DoorPlan, x: number, z: number) => x * p.side >= p.x && Math.hypot(x - p.side * (p.x + 0.34), z - (p.z1 + 0.25)) <= STRIDE;

export function waits(ctx: Ctx, v: Car, p: DoorPlan, by: V3) {
  if (coverTheftOff()) return false;
  if (!walksUp(ctx)) return false;
  planner = walker(ctx)!.wayTo!() ?? planner;
  const [x, z] = frame(v, by.x, by.z);
  return !near(p, x, z);
}

export function coming(ctx: Ctx, v: Car, waited: number, p?: DoorPlan) {
  if (coverTheftOff()) return false;
  const P = walker(ctx);
  if (waited >= LONGEST + 0.2 || P?.vehicle !== v || P.boarding !== 'enter' || (P.climbAt ?? 0) >= -EARLY) return false;
  const s = planner?.seq;
  return !(p && s?.phase === 'walk' && s.at && near(p, s.at.x, s.at.z));
}

export function strayed(j: JackView) {
  if (coverTheftOff()) return false;
  const P = walker(j.ctx);
  return j.haul && P?.boarding === 'enter' && !!P.climbSide && P.climbSide !== j.side;
}

export function carryOn(ctx: Ctx, v: Vehicle, at: number, rate: number) {
  const j = jacking();
  if (!j || j.v !== v || j.plan.style === 'scramble' || at < PARK || j.v.rider) return rate;
  if (!jackHolds(v)) return Math.max(rate, 8);
  if (j.t !== seen.t || (j.rate === 0 && j.held < 2)) { seen.t = j.t; seen.at = ctx.time; }
  return ctx.time - seen.at < 0.5 && ctx.time - since < BUDGET ? 0 : rate;
}
let since = 0;
const seen = { t: 0, at: 0 };
export const begun = (ctx: Ctx) => { since = seen.at = ctx.time; seen.t = -1; };


const SETTLE = 0.7;
export const pullAway = (speed: number, was: number, age: number) => (age < SETTLE && Math.abs(was) >= 0.5 && Math.abs(speed) <= Math.abs(was) + 0.3 ? 0 : speed);


const puller = (p: DoorPlan): P2 => ({ x: p.side * (p.x + 0.4), z: p.z1 + 0.65 });

const TIGHT: readonly (readonly [number, number])[] = [[1.3, 0.1], [1.3, 0.4], [1.3, -0.15], [1.1, 0.1], [1.1, 0.35], [1.1, -0.2], [0.9, 0.05], [0.9, 0.3]];
const TIGHT_AWAY: readonly (readonly [number, number])[] = [[1.25, 0.9], [1.25, 0.4], [1.25, 1.2], [0.95, 0.8], [0.95, 0.3], [0.95, 1.2], [0.75, 0.5], [1.6, 0.2], [1.6, 1.3]];

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;

function blocked(ctx: Ctx, v: Car, a: P2, b: P2, y: number, more: number) {
  const A = spot(v, a.x, 0, a.z), B = spot(v, b.x, 0, b.z), dx = B.x - A.x, dz = B.z - A.z, n = Math.hypot(dx, dz);
  return n > 0.01 && !!ctx.physics.raycast({ x: A.x, y, z: A.z }, { x: dx / n, y: 0, z: dz / n }, n + more, SOLID, v.body ?? undefined);
}

export function squeeze(ctx: Ctx, v: Car, p: DoorPlan, from: P2, y: number, thief: boolean) {
  const edge = { x: p.side * (p.x + 0.15), z: from.z }, t = puller(p);
  for (const [far, a] of thief ? TIGHT : TIGHT_AWAY) {
    const at = { x: from.x + p.side * Math.cos(a) * far, z: from.z + Math.sin(a) * far };
    if (thief && Math.hypot(at.x - t.x, at.z - t.z) < 0.75) continue;
    const w = spot(v, at.x, 0, at.z);
    if (ctx.geo.buildingAt(w.x, w.z)) continue;
    const hit = ctx.physics.raycast({ x: w.x, y: y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static);
    const fy = hit?.point.y ?? y;
    if (Math.abs(fy - y) > 0.4) continue;
    if (blocked(ctx, v, edge, at, fy + 1, 0.35) || blocked(ctx, v, edge, at, fy + 0.5, 0.3)) continue;
    if (blocked(ctx, v, at, { x: at.x, z: at.z + 0.3 }, fy + 1, 0) || blocked(ctx, v, at, { x: at.x, z: at.z - 0.3 }, fy + 1, 0)) continue;
    return { at, y: fy };
  }
  return null;
}

export const flank = (v: Car, p: DoorPlan) => Math.max(0, v.spec.w / 2 - p.x - 0.12);

export function standsAt(ctx: Ctx, v: Car, from: P2, at: P2, y: number) {
  const w = spot(v, at.x, 0, at.z);
  if (ctx.geo.buildingAt(w.x, w.z)) return false;
  const fy = ctx.physics.raycast({ x: w.x, y: y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static)?.point.y ?? y;
  return Math.abs(fy - y) <= 0.4 && !blocked(ctx, v, from, at, fy + 1, 0.35);
}

export function fitting(ctx: Ctx, v: Car, style: Style, p: DoorPlan, land: P2, y: number): Style {
  if (style !== 'yield') return style;
  const post = { x: p.side * (p.x + 0.5), z: p.z1 + 0.35 };
  return standsAt(ctx, v, post, { x: post.x, z: Math.max(p.z1 + 0.95, land.z + 0.75) }, y) ? style : 'haul';
}

interface Grip { over: boolean; body?: unknown; progress?: () => number }

export class OwnDoor<G extends Grip> {
  private mine: G | undefined;
  private door: () => number;
  constructor(leaf: { grips: G[] }, door: () => number) { this.door = door; this.mine = leaf.grips.find((g) => g.progress === door); }
  keep(leaf: { grips: G[] }) {
    for (const g of leaf.grips) {
      if (g === this.mine) g.progress = this.door;
      else if (!g.body && g.progress && g.progress !== this.door) g.over = true;
    }
  }
}
