import { mayDrive } from '../peaceful-entry/keys.ts';
import { borrowable, stillFree } from '../peaceful-borrow-keep/keep.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { driveAboard, driveOff, inDoorway, steadyAboard, type Drive } from '../../player/ncam/buswalk.ts';
import { DriverSide } from '../../player/entry-seats/driverwalk.ts';
import type { DoorGrip } from '../dooranim/api.ts';
import { ridersAboard, stepBusTheft, takeBus } from '../entry-slide/bustheft.ts';
import { upness } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

const OPENING = 0.32;

let walking: { v: Car; player: object; grip: DoorGrip | null } | null = null;
let aside: { v: Car; spots: [number, number][] } | null = null;

export const clearOfThief = (v: Car) => (aside?.v === v ? aside.spots : null);

export const awaitsDriver = (v: Car) => (walking?.v === v && inDoorway(walking.player, v)) || ridersAboard(v);

const fits = (ctx: Ctx, v: Car) => v.kind === 'bus' && (v.owner !== 'transit' || borrowable(v)) && !!ctx.services.player && upness(v) > 0.9 && !(v.depth > 0.3) && v.doorFor?.('driver')?.id === 'bus';

function tell(v: Car, other: () => V3 | null): Drive {
  return { other, planned: (side, path) => { if (side instanceof DriverSide) aside = { v, spots: side.aside(path) }; } };
}

function halt(v: Car) {
  const b = v.body;
  if (!b?.isValid() || !b.isDynamic()) return;
  const l = b.linvel();
  if (Math.hypot(l.x, l.z) < 0.05) return;
  b.setLinvel({ x: 0, y: Math.min(0, l.y), z: 0 }, true);
  if (v.chassis) { v.chassis.preVel.set(0, Math.min(0, l.y), 0); v.chassis.speed = 0; }
  v.speed = 0;
}

function hold(v: Car, player: object, entering: boolean) {
  walking?.grip?.release();
  walking = null;
  if (!inDoorway(player, v)) return false;
  halt(v);
  const grip = v.doors.use('driver', { entering, seconds: 1, keys: [0, 0.1, 0.9, 1], progress: () => (inDoorway(player, v) ? 0.5 : 1) });
  walking = { v, player, grip };
  return true;
}

export function boardBus(ctx: Ctx, v: Car, go: () => void, other: () => V3 | null, _kept: () => boolean) {
  if (!mayDrive(v)) return;
  if (!fits(ctx, v)) { go(); return; }
  const P = ctx.services.player;
  try { takeBus(ctx, v, tell(v, other), (d) => driveAboard(P, v, () => { if (stillFree(v)) go(); }, d)); } finally { aside = null; }
  if (hold(v, P, true)) steadyAboard(P);
}

export function leaveBus(ctx: Ctx, v: Car, other: () => V3 | null, _kept: () => boolean) {
  if (!fits(ctx, v)) return false;
  const P = ctx.services.player;
  driveOff(P, v, tell(v, other));
  return hold(v, P, false);
}

export function openForDriver(dt: number) {
  stepBusTheft(dt);
  if (!walking) return;
  const { v, player, grip } = walking;
  if (!v.alive || !inDoorway(player, v)) { grip?.release(); walking = null; return; }
  const slow = v.model.doorTime;
  if (slow && slow > OPENING && grip) v.flap = Math.min(1, v.flap + dt * (1 / OPENING - 1 / slow));
}
