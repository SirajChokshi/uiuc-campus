import { defineModule } from '../../core/types.ts';
import { Reacher } from './reacher.ts';

let reacher: Reacher | null = null;

export default defineModule({
  name: 'reaching',
  order: 72,
  init() {},
  start(ctx) {
    const P = ctx.services.player;
    if (P?.character?.oneShot) reacher = new Reacher(ctx, P);
  },
  update() { reacher?.update(); },
});
