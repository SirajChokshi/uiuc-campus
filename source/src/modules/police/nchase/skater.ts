import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../driver.ts';

export const FAST = 5.5, SLOW = 3.5;
const GRACE = 1.5;
const SETTLE = 2;
export const BEHIND = 16;

interface Board { readonly riding: boolean; readonly phase?: string }

export class Skater {
  rolling = false;
  private off = 0;
  private since = SETTLE;
  private look = 0;
  private near = false;

  update(ctx: Ctx, dt: number, wanted: boolean, street: (x: number, z: number) => boolean) {
    const p = ctx.services.player, board = (ctx.services as { skate?: Board }).skate;
    if (!board?.riding || p.mode !== 'foot') { this.rolling = false; this.off = this.look = 0; this.since += dt; return; }
    this.since = 0;
    if (!wanted || board.phase === 'bail') { this.rolling = false; return; }
    const sp = Math.hypot(p.velocity.x, p.velocity.z);
    if ((this.look -= dt) <= 0) { this.look = 0.3; this.near = street(p.position.x, p.position.z); }
    if (!this.rolling) {
      if (sp > FAST && this.near) { this.rolling = true; this.off = 0; }
      return;
    }
    this.off = sp < SLOW || !this.near ? this.off + dt : 0;
    if (this.off > GRACE) this.rolling = false;
  }

  get running() { return this.since >= SETTLE; }

  hold(c: { cutting: boolean; rank: number }, tracked: boolean, tail: number, usual: number) {
    c.cutting = false;
    return tracked ? tail + BEHIND + Math.min(c.rank, 4) * 12 : usual;
  }

  body(ctx: Ctx): Body {
    const { position: p, velocity: v } = ctx.services.player;
    return { x: p.x, z: p.z, vx: v.x, vz: v.z, hw: 1, hl: 1.2, yaw: Math.atan2(-v.x, -v.z), stop: true, gap: 10 };
  }
}
