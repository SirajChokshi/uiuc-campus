import { CAR_SHOWN, newcomer, openingAhead } from './state.ts';

export const CAR_AFTER = 6;
export const CAR_FOR = 60;
export const CAR_NEAR = 'Your car is right here. Get in and explore.';

interface World { time?: number; config?: { params?: URLSearchParams; capture?: boolean }; state?: { flags?: Record<string, unknown> }; services?: { activities?: unknown }; input?: { blocked?: boolean } }

export class CarWelcome {
  private ctx: World;
  private t = 0;
  private led = -1;
  constructor(ctx: World) { this.ctx = ctx; }
  private get guided() { const q = this.ctx.config?.params; return !!q?.has('guide') || (!this.ctx.config?.capture && !q?.has('noguide')); }

  due(dt: number) {
    if (!this.guided) return true;
    if (openingAhead(this.ctx) || this.ctx.input?.blocked) return false;
    return (this.t += dt) >= CAR_AFTER;
  }
  lead() {
    const flags = this.ctx.state?.flags, k = `activities.${CAR_SHOWN}`;
    if (!this.guided || !flags || flags[k] || !newcomer(this.ctx)) return false;
    flags[k] = 1;
    this.led = 0;
    return true;
  }
  found() { const flags = this.ctx.state?.flags; if (this.guided && flags) flags[`activities.${CAR_SHOWN}`] = 1; this.led = -1; }
  stale(dt: number) {
    if (this.led < 0 || (this.led += dt) < CAR_FOR) return false;
    this.led = -1;
    return true;
  }
}
