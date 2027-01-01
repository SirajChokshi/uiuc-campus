import type { Ctx } from '../../../core/types.ts';

export class Stereo {
  private on = false;

  takes(ctx: Pick<Ctx, 'services'>, id: string | null) {
    const s = ctx.services;
    if (s.player?.vehicle) return (this.on = false);
    const mine = this.on || !!(s.homes?.current || s.interiors?.inside);
    this.on = mine && id !== null;
    return mine;
  }
}
