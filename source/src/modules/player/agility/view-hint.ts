import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Host } from './host.ts';

export const SLIDE_TAUGHT = 'controls.slide';
const AFTER = 1.5, SHOWN = 5;
const ENOUGH = 2;

export class SlideHint {
  private h: Host; private ctx: Ctx;
  private ran = 0; private shown = 0; private idle = 0; private up = 0;
  private off: (() => void) | null = null;
  private item: Interaction | null = null;
  private done = false;

  constructor(h: Host) {
    this.h = h; this.ctx = h.ctx;
    this.done = !!h.ctx.config?.params?.has('nohints') || !h.ctx.interactions || !h.ctx.state?.flags;
  }

  learned() {
    if (this.done) return;
    this.done = true;
    this.ctx.state.flags[SLIDE_TAUGHT] = true;
    this.hide();
  }

  private hide() { this.off?.(); this.off = this.item = null; this.ran = this.shown = this.idle = this.up = 0; }

  private able() {
    const h = this.h, S = this.ctx.services;
    return h.sprinting && h.active && !h.indoors && !this.ctx.input.blocked && h.wading.depth <= 0.2 && !h.melee?.target && !h.cam.director.active && !h.cam.focused
      && (!this.ctx.input.usingPad || (!h.agility?.intent?.quiet && (h.sprintLatch || !!this.ctx.input.tuning?.toggleSprint))) && S.activities?.active?.kind !== 'intro' && !S.activities?.objective?.timeLeft;
  }

  frame(dt: number) {
    if (this.done) return;
    if (!this.off) {
      if (!this.h.sprinting) { this.ran = 0; return; }
      if (this.ctx.state.flags[SLIDE_TAUGHT]) { this.done = true; return; }
      if ((this.ran += dt) < AFTER) return;
      if (!this.able() || this.ctx.interactions.active.some((p) => p.label)) { this.ran = AFTER - 0.5; return; }
      const pad = this.ctx.input.usingPad;
      this.item = { label: !pad ? 'Slide' : this.ctx.input.tuning?.toggleSprint ? 'Double-tap to slide' : 'Press again to slide', at: null, action: pad ? 'sprint' : 'slide', priority: -0.5, run: () => {} };
      this.off = this.ctx.interactions.add(this.item);
      return;
    }
    if (this.ctx.interactions.active.some((p) => p.item === this.item)) this.shown += dt;
    if (this.shown >= ENOUGH) this.ctx.state.flags[SLIDE_TAUGHT] = true;
    if (this.shown >= SHOWN) { this.learned(); return; }
    this.up += dt;
    this.idle = this.able() ? 0 : this.idle + dt;
    if (this.idle > 0.6 || this.up > SHOWN * 2) {
      if (this.shown >= ENOUGH) this.learned(); else this.hide();
    }
  }
}
