import { borrowed, borrowing, borrowLabel, endBorrow, mayReenter, watchOccupied } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import { callOffAboard, inDoorway } from '../../player/ncam/buswalk.ts';
import { keepWay } from '../carin/state.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';
import { upness, type FleetHost, type Life } from '../roadlife/state.ts';
import { borrowFrom } from '../../../core/peaceful-saves/borrowed.ts';
import type { Car } from '../vehicle.ts';
import { hasKeys, isOwn, mayDrive } from './keys.ts';

const AMBIENT = new Set(['vehicles', 'traffic', 'police', 'transit', 'responders', 'cabby']);
const NEAR = 14;

interface V3 { x: number; y: number; z: number }
interface Walker {
  position: V3; boarding?: string | null; climbAt?: number;
  mount?: { entering: boolean } | null;
  character?: { object: { position: V3; rotation: { y: number } } };
  turnBack?(go: () => void, at?: V3 & { yaw: number }): boolean;
}
interface Road {
  ctx: Ctx; host: FleetHost; lives: { get(v: Car): Life | undefined }; people: { list: { of: Car; climb: { back?: unknown } | null; a: unknown }[] };
  doors: { boarding(v: Car): boolean; end(v?: Car): void }; keyed: boolean; last: Car | null;
}
interface Walk { v: Car; driver: Car['driver']; vacant: boolean; fresh: boolean; was: Car | null; enterable: boolean; lock: Life['lock']; off?: boolean }

let road: Road | null = null, walk: Walk | null = null;
const climbing = (v: Car) => !!road?.people?.list?.some((d) => d.of === v && !!d.climb?.back && !d.a);

watchOccupied((v) => climbing(v as Car));

export function borrowKnow(life: object) {
  road = life as Road;
  walk = null;
}

const ambient = (v: Car) => AMBIENT.has(v.owner) && !hasKeys(v);
const mission = () => !!road?.ctx.services.activities?.active;
const booking = (v: Car) => !!(road?.ctx.services.activities as { packs?: { ridesProbe?: { job?: { v?: Car } | null } }[] } | undefined)?.packs?.some((q) => q.ridesProbe?.job?.v === v);
const loose = (v: Car) => {
  const k = road?.lives.get(v);
  return !!k?.lock && !k.hold && ambient(v) && !booking(v) && !mission() && !k.lock.reason;
};
const held = (v: Car) => {
  const k = road?.lives.get(v);
  return !!k && !!(k.hold || (k.lock && !loose(v)) || (k.rules && mission()));
};

export const borrowLock = (v: Car, lock: Life['lock'] | undefined) => (lock && borrowing() && loose(v) && mayDrive(v) ? null : lock ?? null);

export const borrowEnterable = (v: Car) => v.enterable || (borrowing() && ambient(v) && mayDrive(v) && !held(v));

export function borrowMayNow(v: Car) {
  if (!borrowing() || hasKeys(v)) return true;
  if (v.driver === 'player' || !coverMayWalk(v) || !borrowEnterable(v)) return false;
  return !borrowLock(v, road?.lives.get(v)?.lock);
}

export function borrowPrompt(v: Car) {
  if (!borrowing() || borrowLock(v, road?.lives.get(v)?.lock) || upness(v) < 0.5) return null;
  return borrowLabel(v, v.name);
}

let only = false;
export function borrowFreeFirst(all: readonly Car[], best: Car | null, prev: Car | null, choose: (prev: Car | null) => Car | null) {
  if (!best || !borrowing() || hasKeys(best) || !road) return best;
  const p = road.ctx.services.player.position, near = (v: Car) => Math.abs(v.position.x - p.x) < NEAR && Math.abs(v.position.z - p.z) < NEAR;
  if (!all.some((v) => near(v) && isOwn(v))) return best;
  only = true;
  try { return choose(prev && isOwn(prev) ? prev : null) ?? best; } finally { only = false; }
}
export const borrowOffered = (v: Car) => ((!only || isOwn(v)) && borrowEnterable(v));

const unlocked = new Map<Car, Life['lock']>();
export function borrowUnlock(v: Car) {
  const k = road?.lives.get(v);
  if (!k || !borrowing() || !loose(v)) return;
  unlocked.set(v, k.lock);
  k.lock = null;
}

export function borrowBegin(v: Car): Walk | null {
  if (!borrowing() || hasKeys(v) || !road) return null;
  const k = road.lives.get(v), lock = unlocked.get(v) ?? (k && loose(v) ? k.lock : null);
  unlocked.delete(v);
  if (k && lock) k.lock = null;
  borrowFrom(v, v.spot);
  const w = { v, driver: v.driver, vacant: v.unoccupied, fresh: !borrowed(v), was: road.last, enterable: v.enterable, lock };
  return w;
}

export function borrowBegan(w: Walk | null) {
  if (!w || !road) return;
  (w.v as { enterable: boolean }).enterable = true;
  w.v.unoccupied = false;
  walk = road.keyed ? w : null;
}

function outside(l: Road, v: Car) {
  const P = l.ctx.services.player as unknown as Walker;
  if (P.boarding === 'enter') return (P.climbAt ?? 0) < 0.5;
  if (P.mount?.entering || inDoorway(P, v)) return true;
  return P.boarding === undefined && l.doors.boarding(v);
}

function taken(l: Road, w: Walk) {
  const v = w.v;
  if (v.driver !== 'player' || borrowLock(v, l.lives.get(v)?.lock)) return true;
  const was = v.unoccupied, F = l.host as { current: Car | null };
  F.current = null;
  v.driver = w.driver;
  if (w.vacant) v.unoccupied = true;
  try { return !mayDrive(v); } finally { v.driver = 'player'; v.unoccupied = was; F.current = v; }
}

function undo(l: Road, w: Walk) {
  if (!w.fresh) return;
  const v = w.v, k = l.lives.get(v);
  endBorrow(v);
  l.last = w.was;
  if (!w.enterable) (v as { enterable: boolean }).enterable = false;
  if (k && w.lock) k.lock ??= w.lock;
}

function callOff(l: Road, w: Walk) {
  const v = w.v, P = l.ctx.services.player as unknown as Walker, other = v.driver === 'ai' ? 'ai' : w.driver, unoccupied = v.driver === 'ai' ? v.unoccupied : w.vacant;
  const exit = () => l.host.exit();
  const o = P.character?.object;
  w.off = true;
  const stood = callOffAboard(P, v, (at) => !!P.turnBack?.(exit, at)) || !!P.turnBack?.(exit)
    || (!!o && !!P.turnBack?.(exit, { x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y }));
  if (!stood) exit();
  l.doors.end(v);
  keepWay(v, null);
  v.unoccupied = unoccupied;
  if (other === 'ai') v.driver = 'ai';
}

export function borrowLeft(v: Car) {
  if (walk?.v !== v || !road) return;
  const w = walk;
  walk = null;
  if (v.driver === 'none') v.unoccupied = w.vacant;
  if (w.off || !mayReenter(v)) undo(road, w);
}

export function borrowTick() {
  const l = road;
  if (!l) return;
  for (const [v, lock] of unlocked) {
    const p = l.ctx.services.player.position, k = l.lives.get(v);
    if (v.alive && mayDrive(v) && Math.hypot(v.position.x - p.x, v.position.z - p.z) < NEAR) continue;
    if (k) k.lock ??= lock;
    unlocked.delete(v);
  }
  const w = walk;
  if (!w) return;
  if (l.host.current !== w.v) borrowLeft(w.v);
  else if (taken(l, w)) callOff(l, w);
  else if (!outside(l, w.v)) walk = null;
}

export const borrowKept = (v: Car) => borrowed(v);

export const borrowQuiet = (v: Car) => borrowing() && ambient(v) && mayDrive(v);
