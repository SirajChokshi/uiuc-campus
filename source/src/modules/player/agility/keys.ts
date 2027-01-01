import type { Ctx } from '../../../core/types.ts';
import { SPRINT_BUTTON } from '../keys-fight/sprint.ts';

export const DOUBLE = 0.4;

export class SlideKey {
  private ctx: Ctx;
  private latched = false;
  private mine = false;
  private tapped = -Infinity;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  read(latched: boolean, quiet = false) {
    const i = this.ctx.input, was = this.latched;
    this.latched = latched;
    if (!i.padHeld?.(SPRINT_BUTTON)) this.mine = false;
    if (i.tuning?.toggleSprint && i.usingPad) return this.toggled(was, quiet);
    this.tapped = -Infinity;
    if (i.pressed('slide')) return true;
    if (!quiet && i.usingPad && was && latched && i.pressed('sprint') && i.padHeld?.(SPRINT_BUTTON)) return (this.mine = true);
    return false;
  }
  private toggled(was: boolean, quiet: boolean) {
    const i = this.ctx.input, now = this.ctx.time;
    const b = i.pressed('sprint') && !!i.padHeld?.(SPRINT_BUTTON);
    this.latched = !!i.held('sprint');
    if (i.pressed('slide')) return true;
    if (quiet) { this.tapped = -Infinity; return false; }
    if (!b) return false;
    const again = now - this.tapped;
    this.tapped = -Infinity;
    if (was && !this.latched) this.tapped = now;
    else if (!was && this.latched && again >= 0 && again <= DOUBLE) return (this.mine = true);
    return false;
  }
  held() { const i = this.ctx.input; return i.held('slide') || (this.mine && !i.blocked && !!i.padHeld?.(SPRINT_BUTTON)); }
}
