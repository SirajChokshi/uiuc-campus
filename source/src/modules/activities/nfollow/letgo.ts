import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';

const DOWNCAST: Anim[] = ['shake_head', 'shrug'];

export function letGo(ctx: Ctx, a: Actor, here: XZ, rest: Anim, seen: boolean, k: number): number {
  if (!seen || ctx.services.player.dead || ctx.state.health <= 0) return 0;
  a.stop();
  if (rest === 'sit_ground' || rest === 'sit' || rest === 'kneel') return 2 + k * 3;
  a.face(here);
  const g = DOWNCAST[k < 0.5 ? 0 : 1];
  a.play('idle');
  if (ctx.services.characters?.clipInfo?.(g)) a.play(g, 1.5);
  return 1.6 + k * 1.6;
}
