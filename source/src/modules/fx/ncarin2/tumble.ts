import type { Ctx } from '../../../core/types.ts';

const WITHIN = 1;

export class Tumble {
  private ctx: Ctx;
  private at = -9;
  constructor(ctx: Ctx) { this.ctx = ctx; ctx.events.on('vehicle:bailout', () => { this.at = ctx.time; }); }

  static fell(source?: string) { return source === 'bailout'; }

  impact(speed: number) {
    if (this.ctx.time - this.at > WITHIN) return speed;
    this.at = -9;
    return Math.min(speed, 4 + speed / 5);
  }
}
