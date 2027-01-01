import { ModelOccluders } from '../../../core/hillclimb/frame/frvis-occluders.ts';
import { exitShell } from '../../../core/hillclimb/walkin-exit-shell.ts';
import type { Crossing, Part, PartMaker, WalkIn } from './walkin-api.ts';
import { Linger } from './walkin-exit-grainger-hold.ts';
import { holds } from './walkin-exit-grainger-scope.ts';

export class Exit {
  private w: WalkIn;
  private linger: Linger;

  constructor(w: WalkIn) { this.w = w; this.linger = new Linger(w.ctx.renderer, ModelOccluders.prototype); exitShell.also.add(this.follow); }

  crossing(c: Crossing) { if (c.inside && holds(c.door.spec.id)) this.linger.before(c.load.group); else this.linger.end(); }
  crossed(c: Crossing) { if (!c.inside && holds(c.door.spec.id) && this.w.shell?.trailing) this.linger.after(); else this.linger.end(); this.follow(); }

  follow = () => {
    const w = this.w, c = w.now;
    if (this.linger.on && (!c || c.inside || !w.shell?.trailing)) this.linger.end();
  };

  get stats() { return { walls: this.linger.on }; }
  clear() { this.linger.end(); }
}

const make: PartMaker = (w) => {
  if (!w.ctx.renderer || !w.ctx.scene || w.ctx.config.capture) return null;
  const e = new Exit(w);
  const part: Part & { exit: Exit } = {
    exit: e,
    tick: () => e.follow(),
    crossing: (c) => e.crossing(c),
    crossed: (c) => e.crossed(c),
    closed: () => e.follow(),
    rest: () => e.clear(),
  };
  return part;
};
export default make;
