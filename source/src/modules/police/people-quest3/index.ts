import type { Ctx } from '../../../core/types.ts';
import { noteCast } from './aftermath.ts';
import { keepOff, type Patrol } from './course.ts';

export { leftover, watchAftermath as watchQuests } from './aftermath.ts';

export function tendQuests<C extends Patrol>(ctx: Ctx, off: boolean, cars: readonly C[], seen: (x: number, z: number) => boolean, drop: (c: C) => void) {
  if (!off) return;
  noteCast(ctx);
  keepOff(ctx, cars, seen, drop);
}
