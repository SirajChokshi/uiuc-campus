import { memcap, type Budget } from '../core/memcap/index.ts';
import { cut, type Any, type Lane } from './api.ts';
import { doorExt } from './door-ext.ts';

export const REST = 8;

export class IdleSplit {
  private idle = 0;
  private core: () => Any;
  readonly stats = { freed: 0 };

  constructor(core: () => Any, budget: Budget = memcap) {
    this.core = core;
    budget.hold({
      name: 'start.doorsplit', tiers: ['spare'],
      held: () => ({ cpu: 0, gpu: this.bytes() }),
      evict: (t, _want, pool) => (t === 'spare' && pool === 'gpu' && this.idle > 2 ? this.free() : 0),
    });
  }

  private bytes() {
    const c = this.core();
    return c && !c.views.shown && !c.keeper.held ? c.views.splitter.bytes ?? 0 : 0;
  }
  private free() {
    const n = this.bytes();
    if (n) { this.core().views.splitter.free(); this.stats.freed++; }
    return n;
  }
  tick(dt: number) {
    if (!this.bytes()) { this.idle = 0; return; }
    if ((this.idle += dt) > REST) { this.free(); this.idle = 0; }
  }
}

let split: IdleSplit | null = null;
export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture) return;
    split = new IdleSplit(() => doorExt.core);
    cut.notes.stgdoorsSplit = split.stats;
  },
  lateUpdate(dt) { split?.tick(dt); },
};
