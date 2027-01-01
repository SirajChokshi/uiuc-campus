import type { Ctx } from '../../../core/types.ts';
import { clamp, wrap, yawOf } from '../melee/rules.ts';
import { Footwork } from '../njump/footwork.ts';

export const wanted = (ctx: { services?: { police?: { level?: number } } } | undefined) => (ctx?.services?.police?.level ?? 0) > 0;

export class PlainFootwork extends Footwork {
  private ctx: () => Ctx;
  private way = 0;
  private plain = false;
  private to: [number, number] = [0, 0];
  constructor(ctx: () => Ctx) { super(); this.ctx = ctx; }

  override read(wx: number, wz: number, ws: number, view: number, to: number) {
    super.read(wx, wz, ws, view, to);
    this.plain = wanted(this.ctx());
    if (!this.plain || ws <= 0) return;
    this.way = yawOf(wx, wz);
    this.rel = wrap(this.way - to);
  }
  override get circling() { return !this.plain && super.circling; }
  override heading(to: number) { return this.plain ? this.way : super.heading(to); }
  override move(tx: number, tz: number, d: number, sp: number, solid: boolean): [number, number] {
    if (!this.plain) return super.move(tx, tz, d, sp, solid);
    let x = -Math.sin(this.way) * sp, z = -Math.cos(this.way) * sp;
    const into = x * tx + z * tz;
    if (solid && into > 0) { const cut = into * (1 - clamp((d - 0.9) / 0.3, 0, 1)); x -= tx * cut; z -= tz * cut; }
    this.to[0] = x; this.to[1] = z;
    return this.to;
  }
}
