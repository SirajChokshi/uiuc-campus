import { fightsAllowed } from '../peaceful-fight/block.ts';
import { watchNotices } from '../entry-cues/notices.ts';
import type { Ctx } from '../../../core/types.ts';
import { afterClimb } from '../entry-cross/climbout.ts';
import { guideFights } from '../nhome/fightguide.ts';
import { Melee, type Host } from './director.ts';

export type { Melee };
export const installMelee = (ctx: Ctx, host: Host) => {
  if (!fightsAllowed()) return afterClimb(ctx, host, (h) => new Melee(ctx, h));
  const m = guideFights(ctx, host, afterClimb(ctx, host, (h) => new Melee(ctx, h)));
  watchNotices(ctx, m);
  return m;
};
