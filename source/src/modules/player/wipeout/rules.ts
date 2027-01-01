import type { GameEvents } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

type Crash = GameEvents['vehicle:crash'];
type Car = Pick<Vehicle, 'kind' | 'yaw' | 'size' | 'position'> & { seat?: { x: number; y: number; z: number } };

export const EJECT_SPEED = 22, EJECT_JOLT = 17;
export const EJECT_JOLT_CAR = 12;
const STAYS = new Set(['bus', 'truck', 'firetruck', 'ambulance', 'bike', 'scooter']);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Throw {
  k: number;
  jolt: number;
  speed: number; lift: number;
  spin: number;
  rest: number; most: number;
  before?: { x: number; z: number };
  skew?: number;
}

export function ejection(e: Crash, car: Car, before: { x: number; z: number }): Throw | null {
  const W = e.weighed;
  if (!W?.ejects || STAYS.has(car.kind) || car.size.z > 7) return null;
  const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
  if (!(before.x * fx + before.z * fz >= EJECT_SPEED)) return null;
  const square = -(W.nx * fx + W.nz * fz);
  if (!(square >= 0.75)) return null;
  const jolt = W.jolt * square, other = e.other;
  const gives = !!other && other.size.z <= 7 && !STAYS.has(other.kind);
  const how = throwFor(gives ? Math.max(jolt, e.force * square, EJECT_JOLT + Math.max(0, jolt - EJECT_JOLT_CAR)) : jolt);
  const left = (x: number, z: number) => x * fz - z * fx;
  const at = other?.position ?? e, half = Math.max(0.5, car.size.x / 2);
  const off = left(at.x - car.position.x, at.z - car.position.z) / half, slack = other ? 0.15 : 0.35;
  const corner = Math.sign(off) * clamp((Math.abs(off) - slack) / (1 - slack), 0, 1);
  const skew = -left(W.nx, W.nz) * 1.8 + (left(before.x, before.z) / Math.hypot(before.x, before.z)) * 2 - corner * 0.8;
  how.before = { x: before.x, z: before.z };
  how.skew = Number.isFinite(skew) ? clamp(skew, -1, 1) : 0;
  return how;
}

export function throwFor(jolt: number): Throw {
  const k = clamp((jolt - 24) / 24, 0, 1);
  return { k, jolt, speed: clamp(1 + jolt * 0.38, 9, 19), lift: 3 + 1.6 * k, spin: 9 + 4 * k, rest: 0.2 + 0.2 * k, most: 2.2 + 0.5 * k };
}

const CARRIES_ON = new Set(['delivery', 'taxi', 'dash', 'street_race', 'tour', 'photo', 'collectibles', 'car_errand', 'stunt_challenge', 'scenic_tour']);
const DETOUR = 12;

export const allowsEjection = (a: { kind: string } | null | undefined, left?: number) => !a || (CARRIES_ON.has(a.kind) && !(left !== undefined && left < DETOUR));
