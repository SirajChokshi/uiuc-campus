import type { Ctx } from '../../../../core/types.ts';
import type { Chassis, Controls } from '../../chassis.ts';
import type { Car } from '../../vehicle.ts';
import type { Wear } from './feel.ts';

export interface Limping {
  any: boolean;
  feel(ctx: Ctx, v: Car, c: Chassis): Wear | undefined;
  owns(v: Car): boolean;
  before(v: Car, c: Chassis, dt: number, k: Controls, grip: number, health: number): Controls;
  grip: number; health: number;
  after(v: Car, c: Chassis, dt: number): void;
  engine(v: Car, plain: number): number;
  bare(): void;
  pose(): void;
}

export const limping: { now: Limping | null } = { now: null };
