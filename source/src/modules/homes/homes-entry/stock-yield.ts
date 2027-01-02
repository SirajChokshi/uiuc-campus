import { motionOf, type Motion } from '../../../core/preload-approach.ts';
import type { Ctx } from '../../../core/types.ts';

export const HEED = {
  far: 550,
  hold: 2, off: 1,
  fast: 20,
  miss: 160,
  most: 25000,
  back: 0.5,
};

export class Heading {
  private held = 0;
  private off = 0;
  private at = -Infinity;
  on = false;

  judge(m: Motion, x: number, z: number, r: number, t: number) {
    const dt = Math.min(1, Math.max(0, t - this.at));
    this.at = t;
    const len = Math.hypot(x - m.x, z - m.z);
    if (!m.riding || len - r > HEED.far || m.speed > HEED.fast) return this.drop();
    const cos = m.speed > 0 ? m.closing(x, z) / m.speed : 0;
    const miss = len * Math.sqrt(Math.max(0, 1 - cos * cos));
    const toward = m.speed > 3 && cos > 0.7 && miss < r + HEED.miss;
    if (this.on) {
      this.off = m.speed > 3 && !toward ? this.off + dt : 0;
      if (this.off >= HEED.off) return this.drop();
      return true;
    }
    this.held = toward ? this.held + dt : Math.max(0, this.held - dt);
    this.on = this.held >= HEED.hold;
    return this.on;
  }

  private drop() { this.held = this.off = 0; return (this.on = false); }
}

export class YieldBudget {
  private used = 0;
  private at = -Infinity;
  private on = false;
  private spent = false;

  may(want: boolean, now: number) {
    const dt = Number.isFinite(this.at) ? Math.max(0, now - this.at) : 0;
    this.at = now;
    this.used = this.on ? this.used + dt : Math.max(0, this.used - dt * HEED.back);
    if (this.used >= HEED.most) this.spent = true;
    else if (this.used <= HEED.most / 2) this.spent = false;
    this.on = want && !this.spent;
    return this.on;
  }
}

export class Headings {
  private all: (() => void)[] = [];
  watch(ctx: Ctx, home: { spec: { origin: readonly number[] }; radius?: number }) {
    const h = new Heading(), o = home.spec.origin;
    this.all.push(() => {
      const p = ctx.services.player;
      if (p?.position) h.judge(motionOf(ctx, p, ctx.time), o[0], o[2], home.radius ?? 0, ctx.time);
    });
    return () => h.on;
  }
  frame() { for (const f of this.all) f(); }
}
