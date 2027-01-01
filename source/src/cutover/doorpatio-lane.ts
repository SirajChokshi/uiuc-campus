import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { KeptShade } from './doorpatio-shade.ts';
import { openLight, startClearing } from './doorpatio.ts';

let shade: KeptShade | null = null;

export const lane: Lane = {
  open(ctx: Ctx) { openLight(ctx); },
  start(ctx: Ctx) {
    startClearing(ctx);
    const q = ctx.config.params, env: Any = ctx.services.env;
    if (!env?.movers || !ctx.renderer.shadowMap?.enabled || q.get('inlight') === 'off' || q.get('inside') === 'off' || (q.get('doorpatio') ?? '').split(',').includes('-shade')) return;
    shade = new KeptShade(ctx);
    (cut.notes.doorpatio as Any).shade = shade.stats;
    (globalThis as Any).__doorpatio.shade = shade;
  },
  lateUpdate(dt) { shade?.tick(dt); },
};
