import { cut, type Lane } from './api.ts';
import { EngineFlow } from './tripflow.ts';

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture || !cut.engine) return;
    const flow = new EngineFlow(ctx, cut.engine);
    flow.use();
    cut.notes.tripflow = flow.stats;
  },
};
