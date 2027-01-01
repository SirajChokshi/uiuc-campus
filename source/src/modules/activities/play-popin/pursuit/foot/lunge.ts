import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../../core/geo.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { Anim } from '../../../../characters/api.ts';
import type { DrivenBody, PlayerDriver } from '../../../../player/api.ts';
import { spares } from '../../../peaceful-people/rules.ts';

export class Lunge implements PlayerDriver {
  private ctx: Ctx; private to: () => XZ; private body: DrivenBody | null = null;
  private t = 0; private hit = -1; private land: () => void; private pose: Anim; private over = false;

  constructor(ctx: Ctx, to: () => XZ, land: () => void) { this.ctx = ctx; this.to = to; this.land = land; this.pose = ctx.services.characters?.clipInfo?.('shove') ? 'shove' : 'punch'; }

  start() {
    if (spares('tackle')) return false;
    const P = this.ctx.services.player;
    if (P.mode !== 'foot' || P.performing || P.traversing) return false;
    this.body = P.lendBody?.(this) ?? null;
    if (!this.body) return false;
    this.body.rush = true;
    this.body.play('sprint', 9);
    return true;
  }
  get active() { return !!this.body && !this.over; }

  step(dt: number, b: DrivenBody) {
    this.t += dt;
    const q = this.to(), dx = q[0] - b.feet.x, dz = q[1] - b.feet.z, d = Math.hypot(dx, dz) || 1e-3;
    b.yaw += wrapAngle(yawFromDir(dx, dz) - b.yaw) * Math.min(1, dt * 18);
    if (this.hit < 0) {
      if (d < 2.2 && this.pose !== 'run') { b.play(this.pose); this.pose = 'run'; }
      const v = Math.min(11, Math.max(0, d - 1.1) / dt);
      b.vel.x = (dx / d) * v; b.vel.z = (dz / d) * v;
      if (d < 1.3 || this.t > 0.55) {
        b.vel.x = b.vel.z = 0;
        this.hit = this.t;
        if (this.pose !== 'run') b.play(this.pose);
        b.rush = false; b.dip(2);
        this.land();
      }
    } else {
      b.vel.x *= 0.85; b.vel.z *= 0.85;
      if (this.t - this.hit > 0.6) { b.vel.x = b.vel.z = 0; b.step(dt); this.stop(); return; }
    }
    b.step(dt);
  }
  lost() {
    this.body = null; this.over = true;
    if (this.hit < 0) { this.hit = this.t; this.land(); }
  }
  stop() {
    if (this.over) return;
    this.over = true;
    if (this.body) { this.body = null; this.ctx.services.player.lendBody?.(null); }
  }
}
