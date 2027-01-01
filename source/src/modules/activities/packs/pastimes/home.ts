import type * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { PlayerService } from '../../../player/api.ts';
import { clamp, homePace, homeShare, homeTime } from './rules.ts';

interface Trip {
  P: PlayerService; o: THREE.Object3D;
  x: number; y: number; z: number; d: number;
  len: number; t: number; yaw: number; turned: number;
  base: { x: number; y: number; z: number; yaw: number };
  drawn: { x: number; y: number; z: number; yaw: number };
  striding: boolean;
}

let trip: Trip | null = null;
const hooked = new WeakSet<Ctx>();
const able = (P: PlayerService) => P.mode === 'foot' && !P.dead && !P.vehicle && !P.traversing && !P.boarding && !P.performing;
const pace = (P: PlayerService) => Math.hypot(P.velocity.x, P.velocity.z);
const ours = (T: Trip) => T.o.position.x === T.drawn.x && T.o.position.y === T.drawn.y && T.o.position.z === T.drawn.z;

export function comeHome(ctx: Ctx, x: number, y: number, z: number, yaw: number) {
  dropHome();
  const P = ctx.services.player, o = P.character?.object, d = Math.hypot(x, z);
  if (!o || !able(P) || (d < 0.02 && Math.abs(y) < 0.02 && Math.abs(wrapAngle(yaw - P.yaw)) < 0.1)) return;
  hook(ctx);
  trip = { P, o, x, y, z, d, len: homeTime(d), t: 0, yaw, turned: 0, striding: false,
    base: { x: P.position.x, y: P.position.y, z: P.position.z, yaw: P.yaw }, drawn: { x: NaN, y: NaN, z: NaN, yaw: NaN } };
  show(trip);
}

export function dropHome() {
  const T = trip;
  if (!T) return null;
  trip = null;
  rest(T);
  if (ours(T)) T.o.position.set(T.base.x, T.base.y, T.base.z);
  if (T.o.rotation.y === T.drawn.yaw) T.o.rotation.set(0, T.base.yaw, 0);
  T.o.updateMatrixWorld();
  return { yaw: T.drawn.yaw };
}
const settle = (t: number) => clamp(t / 0.3, 0, 1);

function rest(T: Trip) {
  if (!T.striding) return;
  T.striding = false;
  const P = T.P, c = P.character;
  if (P.dead || P.vehicle || P.traversing || P.boarding || P.performing || P.mode !== 'foot' || P.grounded === false) return;
  const v = pace(P);
  if (v > 0.5) c.play('run', v); else c.play('idle');
}

export function walkHome(dt: number) {
  const T = trip;
  if (!T) return;
  if (!able(T.P) || (T.t += dt) >= T.len) { dropHome(); return; }
  const u = T.t / T.len, v = T.d > 0 ? homePace(u) * T.d / T.len : 0, P = T.P, own = pace(P);
  const mx = P.velocity.x - (T.d > 0 ? (T.x / T.d) * v : 0), mz = P.velocity.z - (T.d > 0 ? (T.z / T.d) * v : 0), m = Math.hypot(mx, mz);
  const running = T.d > 1 && v > 0.8;
  const goal = running && m > 0.8 ? yawFromDir(mx, mz) : T.base.yaw;
  T.yaw = wrapAngle(T.yaw + wrapAngle(goal - T.yaw) * Math.min(1, dt * 14));
  T.turned = clamp((u - 0.6) / 0.4, 0, 1);
  const c = P.character;
  if (running && own < 0.5 && P.grounded !== false) { T.striding = true; c.play(v > 6 ? 'sprint' : 'run', Math.min(v, 7.5)); }
  else rest(T);
}

function show(T: Trip) {
  if (!able(T.P)) { dropHome(); return; }
  const o = T.o, p = o.position, b = T.base, w = T.drawn;
  if (!ours(T)) { b.x = p.x; b.y = p.y; b.z = p.z; b.yaw = o.rotation.y; }
  const k = homeShare(T.t / T.len), e = T.turned * T.turned * (3 - 2 * T.turned);
  w.x = b.x + T.x * k; w.y = b.y + T.y * (1 - settle(T.t)); w.z = b.z + T.z * k;
  w.yaw = T.yaw + wrapAngle(b.yaw - T.yaw) * e;
  p.set(w.x, w.y, w.z);
  o.rotation.set(0, w.yaw, 0);
  w.yaw = o.rotation.y;
  o.updateMatrixWorld();
}

function hook(ctx: Ctx) {
  if (hooked.has(ctx)) return;
  hooked.add(ctx);
  ctx.events.on('player:teleport', () => { dropHome(); });
  const scene = ctx.scene, before = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) {
    if (trip && args[2] === ctx.camera) {
      try { show(trip); } catch (e) { trip = null; console.warn('[pastimes]', e); }
    }
    before.apply(this, args);
  };
}

export interface Steer {
  readonly active: boolean;
  readonly drawn: Readonly<V3>;
  move(vx: number, vz: number): void;
  moveTo(to: { x: number; z: number }, opts?: { speed?: number; within?: number }): Promise<boolean>;
  stop(): void;
  face(to: number | null): void;
  hop(height?: number): boolean;
  lift(height: number): void;
  pose(anim: Anim | null, speed?: number): void;
}
type Steerer = { steer?(opts?: { accel?: number; turn?: number }): Steer | null };
export const canSteer = (P: PlayerService) => !!(P as PlayerService & Steerer).steer;
export const steer = (P: PlayerService, accel: number) => (P as PlayerService & Steerer).steer?.({ accel }) ?? null;
