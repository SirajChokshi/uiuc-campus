import { startControls, syncControls, type Context } from '../../core/keys/index.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import { watchPeace } from '../../core/keys/peaceful-controls/watch.ts';
import type {} from '../player/api.ts';
import { FightContext } from '../player/keys-fight/context.ts';
import type {} from '../skate/api.ts';
import type {} from '../vehicles/api.ts';
import { rescueOffered } from '../vehicles/keys-drive/rescue.ts';

function situation(ctx: Ctx) {
  const peace = watchPeace(ctx);
  const fight = new FightContext(ctx);
  const pick = (): Context => {
    const R = ctx.input.controls!, { player: P, skate } = ctx.services;
    if (R.claimed('game')) return 'game';
    if (!P) return 'foot';
    for (const p of ctx.interactions.active) if (p.action === 'unstick') R.offer('unstick');
    if (P.mode === 'drive' || ctx.input.padLayout === 'drive') {
      if (rescueOffered(ctx)) R.offer('unstick');
      return 'drive';
    }
    if (P.mode === 'ride') return 'ride';
    if (skate?.riding) return 'skate';
    return 'foot';
  };
  return (dt: number): Context => peace(fight.read(pick(), dt));
}

export default defineModule({
  name: 'controls',
  order: 1,
  init(ctx) {
    const R = startControls(ctx.input, !ctx.config.capture), read = situation(ctx);
    ctx.input.before = (dt) => {
      const c = read(dt), S = ctx.services;
      R.steering = S.player?.mode === 'locked' && !!S.activities?.active;
      R.set(c);
      if (R.latched.has('walk') && (c !== 'foot' && c !== 'fight' || ctx.input.pressed('sprint'))) R.toggle('walk', false);
      syncControls(R);
    };
  },
});
