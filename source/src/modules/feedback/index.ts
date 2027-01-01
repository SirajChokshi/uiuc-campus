import { defineModule } from '../../core/types.ts';
import { NAMES } from './cues.ts';
import { Director } from './director.ts';
import { Hooks } from './hooks.ts';

let director: Director, hooks: Hooks | undefined;
let step: () => void, frame = 0;
const tick = () => director.update(frame);

export default defineModule({
  name: 'feedback',
  order: 115,
  init(ctx) {
    director = new Director(ctx);
    ctx.services.feedback = {
      cue: (name, o) => director.cue(name, o),
      names: NAMES,
      get rumbleScale() { return director.haptics.scale; },
      set rumbleScale(v) { if (typeof v === 'number' && Number.isFinite(v)) director.haptics.scale = Math.min(1, Math.max(0, v)); },
      stats: () => director.stats(),
    };
  },
  start(ctx) {
    if (!ctx.services.player) return;
    director.listen();
    const h = (hooks = new Hooks(ctx, director));
    step = () => { h.input(); h.update(frame); };
  },
  lateUpdate(dt) {
    if (!hooks) { director.update(dt); return; }
    frame = dt;
    if (dt > 0) hooks.guard(step);
    else frame = 1 / 60;
    hooks.guard(tick);
  },
});
