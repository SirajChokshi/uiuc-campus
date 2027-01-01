import type { RideChassis } from '../../twowheel/chassis.ts';

export interface Crooked {
  turn(want: number, s: number, most: number): number;
  push(a: number, v: number): number;
  slow(decel: number, v: number): number;
  lay(rel: number, hold: number): number;
}

export interface Rides {
  step(c: RideChassis, dt: number, v: number, drive: number, brake: number, rolling: boolean, health: number): Crooked | null;
}

export const crooked: { now: Rides | null } = { now: null };
