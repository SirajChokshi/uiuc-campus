import type { Ctx } from '../../../core/types.ts';

type Cues = { feedback?: { cue?(name: string, o?: object): boolean } };

export class Buzz {
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  private get shared() { return (this.ctx.services as Cues).feedback?.cue ? (this.ctx.services as Cues).feedback : undefined; }

  pulse(strength: number, ms: number, shared = false) {
    if (shared && this.shared) return;
    this.ctx.input.rumble(strength, ms);
  }
  refuse() {
    const f = this.shared;
    if (f?.cue) f.cue('refuse', { strength: 0.3, only: ['rumble'] });
    else this.ctx.input.rumble(0.15, 80);
  }
}
