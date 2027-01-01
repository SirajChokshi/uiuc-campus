import type { RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Car } from '../vehicle.ts';
import { shieldsContact } from './rules.ts';

export function spareRiders(ctx: Ctx, crash: (v: Car, other: RAPIER.Collider) => void) {
  return (v: Car, other: RAPIER.Collider) => {
    if (other.isValid()) {
      const tag = ctx.physics.tagOf(other);
      if (tag?.kind === 'vehicle' && shieldsContact(v, tag.ref as Car)) return;
    }
    crash(v, other);
  };
}
