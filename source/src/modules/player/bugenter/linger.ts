import type { Ctx } from '../../../core/types.ts';

const GRACE = 0.45;

export class Linger {
  private left = 0;

  begin(ctx: Ctx) {
    const i = ctx.input;
    const down = Math.abs(i?.axis?.('back', 'forward') ?? 0) > 0.1;
    this.left = down && !i.held?.('sprint') ? GRACE : 0;
  }

  means(hurry: boolean, dt: number) {
    if (this.left <= 0) return hurry;
    if (!hurry) { this.left = 0; return false; }
    this.left -= dt;
    return this.left <= 0;
  }
}
