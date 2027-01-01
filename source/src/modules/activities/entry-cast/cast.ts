import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Actor } from '../packs/story/hooks.ts';
import { climbOn, type LateClimb } from './late.ts';

export function climbLate(ctx: Ctx, a: Actor, v: Vehicle): LateClimb | null {
  if (!v.cabin?.seats?.length || !a.enter || a.vehicle || Math.abs(v.speed) > 1.5) return null;
  if (Math.hypot(a.position.x - v.position.x, a.position.z - v.position.z) > v.size.z / 2 + 6) return null;
  if (a.state !== 'board') {
    if (!ctx.services.characters?.clipInfo?.('car_enter')?.door) return null;
    a.play('idle');
    void a.enter(v, { seat: 'passenger', run: true });
  }
  return climbOn(ctx, a, v, 'companion', 7, 4);
}
