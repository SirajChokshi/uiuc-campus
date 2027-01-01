import type { SoundHandle } from '../../audio/api.ts';
import type { DamageOpts, LockOpts, VehicleCondition } from '../api.ts';
import type { Car } from '../vehicle.ts';
import { conditionOf } from './rules.ts';

export interface FleetHost {
  readonly all: Car[];
  readonly current: Car | null;
  enter(v: Car): boolean;
  exit(): void;
  recover(v: Car): void;
  unpark?(v: Car): void;
}

export interface Life {
  v: Car;
  lock: LockOpts | null;
  hold: string | null;
  rules: DamageOpts | null;
  cond: VehicleCondition;
  since: number;
  struck: number;
  leaving: number;
  coast: number;
  blamed: boolean;
  alarm: { until: number; loop: SoundHandle | null } | null;
}


const blank = (v: Car): Life => ({ v, lock: null, hold: null, rules: null, cond: conditionOf(v.health, v.flooded), since: 0, struck: 0, leaving: 0, coast: 0, blamed: false, alarm: null });

export class Lives {
  readonly map = new Map<Car, Life>();
  of(v: Car) { let l = this.map.get(v); if (!l) this.map.set(v, (l = blank(v))); return l; }
  get(v: Car) { return this.map.get(v); }
}

export function spot(v: { position: { x: number; y: number; z: number }; yaw: number }, lx: number, ly: number, lz: number) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.position.x + lx * c + lz * s, y: v.position.y + ly, z: v.position.z - lx * s + lz * c };
}
export function frame(v: { position: { x: number; z: number }; yaw: number }, x: number, z: number): [number, number] {
  const dx = x - v.position.x, dz = z - v.position.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return [dx * c - dz * s, dx * s + dz * c];
}
export const upness = (v: Car) => { const q = v.chassis ? v.curQ : v.object.quaternion; return 1 - 2 * (q.x * q.x + q.z * q.z); };
