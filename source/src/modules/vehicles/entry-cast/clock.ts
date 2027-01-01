import type { Ctx } from '../../../core/types.ts';
import { rushed } from '../../player/brisk/brisk.ts';
import type { Vehicle } from '../api.ts';
import { jacking } from '../carin/state.ts';

const AGAINST = 2.6;
const PICKUP = 24;

export interface Haste { gain: number; pickup: number }

export function hasteFor(ctx: Ctx, v: Vehicle, gain: number): Haste {
  return rushed(ctx) && jacking()?.v !== v ? { gain: Math.max(gain, AGAINST), pickup: PICKUP } : { gain, pickup: 12 };
}
