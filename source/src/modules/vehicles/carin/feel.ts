import type { Ctx } from '../../../core/types.ts';
import { Feel } from '../entry-jackfeel/feel.ts';

export class JackFeel {
  private feel: Feel;
  constructor(ctx: Ctx) { this.feel = new Feel(ctx); }
  update(dt: number) { this.feel.update(dt); }
}
