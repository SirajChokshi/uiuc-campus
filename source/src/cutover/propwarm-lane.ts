import { exitwarm } from '../core/exitwarm.ts';
import { cut, type Any, type Lane } from './api.ts';
import { propStats, usable, warmProps } from './propwarm.ts';


export const lane: Lane = {
  start(ctx) {
    (globalThis as Any).__propwarmWatch?.(ctx);
    if (ctx.config.params.get('propwarm') === 'off' || ctx.config.capture || !cut.engine || !usable(ctx)) return;
    const S = (cut.notes.propwarm = propStats()), was = exitwarm.boot;
    exitwarm.boot = () => Promise.resolve(was?.()).then(() => warmProps(ctx, S)).then(() => {});
  },
};
