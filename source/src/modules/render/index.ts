import { defineModule } from '../../core/types.ts';
import { Env } from './env.ts';

let env: Env;

export default defineModule({
  name: 'render',
  order: 10,
  init(ctx) { ctx.services.env = env = new Env(ctx); },
  start() { env.start(); },
  update(dt) { env.update(dt); },
});
