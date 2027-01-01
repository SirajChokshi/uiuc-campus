import type { Ctx } from '../../../core/types.ts';
import { upness } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

const CRAWL = 3.5;
const BITE = 16;
const LONGEST = 0.6;

const vel = { x: 0, y: 0, z: 0 };

export class Still {
  private ctx: Ctx;
  private v: Car | null = null;
  private t = 0;
  private last = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    ctx.events.on('player:board', (e) => {
      const v = e.vehicle as Car;
      if (e.entering || e.done || !v?.body?.isValid() || !v.chassis || v.spec.two || v.depth || v.chassis.grounded < 3 || upness(v) < 0.8) return;
      const l = v.body.linvel(), s = Math.hypot(l.x, l.z);
      if (s < 0.2 || s > CRAWL) return;
      this.v = v; this.t = 0; this.last = s;
    });
  }

  update(dt: number) {
    const v = this.v;
    if (!v) return;
    this.t += dt;
    const b = v.body;
    if (this.t > LONGEST || !v.alive || v.driver !== 'none' || !v.chassis || !b?.isValid() || this.ctx.time - v.lastCrash < 1) { this.v = null; return; }
    const l = b.linvel(), s = Math.hypot(l.x, l.z);
    if (s < 0.05 || s > this.last + 0.5) { this.v = null; return; }
    const k = Math.max(0, s - BITE * dt) / s;
    this.last = s * k;
    vel.x = l.x * k; vel.y = l.y; vel.z = l.z * k;
    b.setLinvel(vel, false);
    v.chassis.preVel.x = vel.x; v.chassis.preVel.z = vel.z;
  }
}
