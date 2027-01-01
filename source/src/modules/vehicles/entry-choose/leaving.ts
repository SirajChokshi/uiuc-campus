import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

export type Leaving = (v: Car, side: number, by: V3) => number | null;

const keepers = new WeakMap<Ctx, Leaving>();
export const lendLeaving = (ctx: Ctx, f: Leaving) => { keepers.set(ctx, f); };
export const leavingAt = (ctx: Ctx, v: Car, side: number, by: V3) => (coverTheftOff() ? null : keepers.get(ctx)?.(v, side, by) ?? null);
