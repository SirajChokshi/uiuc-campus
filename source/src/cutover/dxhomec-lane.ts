import { dx } from '../core/dx-sim4.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Ready } from './dxhomec-ready.ts';
import { homeHooks } from './inbind-hooks.ts';


const part = dx('homec');
let ready: Ready | null = null;

export const lane: Lane = {
  start(ctx) {
    const env: Any = ctx.services.env;
    if (!part.on || ctx.config.capture || !env?.movers || !cut.engine) return;
    const R = (ready = new Ready(ctx, env));
    const ahead = homeHooks.ahead;
    if (ahead) homeHooks.ahead = () => { R.join(ahead()); return ahead(); };
    const arrive = homeHooks.arrive;
    if (arrive) homeHooks.arrive = () => { R.hand(); return arrive(); };
  },
  lateUpdate(dt) {
    if (!ready) return;
    if (!part.on) { ready.hand(); return; }
    ready.tick(dt);
    Object.assign(part.stats, ready.stats, ready.pay.stats);
  },
};
