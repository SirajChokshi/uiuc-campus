import { exitwarm } from '../core/exitwarm.ts';
import { pacingOf } from '../core/pipelines.ts';
import { Single } from '../modules/characters/views.ts';
import { cut, type Lane } from './api.ts';
import { WholeBody } from './steady-pipes-body.ts';
import { BodyAhead } from './steady-pipes-body-ahead.ts';

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.params.get('steadypipes') === '0') return;
    const off = ctx.events.on('game:ready', () => {
      off();
      const pace = pacingOf(ctx.renderer);
      if (!pace) return;
      const whole = new WholeBody(pace, Single.prototype), ahead = BodyAhead.of(ctx, !!cut.notes.doorprep);
      cut.notes.steadyPipes = whole.stats;
      if (!ahead) return;
      whole.readied = (o) => ahead.has(o);
      const was = exitwarm.boot;
      exitwarm.boot = async () => { await was?.(); await ahead.boot((o) => pace.drew(o)); };
      pace.follow(() => {
        if (!pace.pacing) return;
        ahead.tick((o) => pace.drew(o));
        cut.notes.steadyPipesAhead = ahead.stats;
      });
    });
  },
};
