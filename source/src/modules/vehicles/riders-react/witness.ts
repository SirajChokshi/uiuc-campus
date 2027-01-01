import type { Ctx } from '../../../core/types.ts';
import { addKnockWatcher } from '../riders-shared/punch.ts';
import type { Car } from '../vehicle.ts';

export class Witness {
  private ctx: Ctx;
  private hit: { v: Car; x: number; y: number; z: number; at: number; heavy: boolean } | null = null;
  private alarm: ((x: number, z: number, r: number) => void) | null = null;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  listen() {
    addKnockWatcher((ctx, v, punch) => {
      if (ctx !== this.ctx) return;
      this.hook();
      this.hit = { v, x: punch.x, y: punch.y, z: punch.z, at: ctx.time, heavy: punch.heavy };
    });
  }

  private hook() {
    const P = this.ctx.services.pedestrians;
    if (this.alarm || !P?.brawls?.afoot) return;
    const alarm = P.alarm.bind(P);
    this.alarm = alarm;
    P.alarm = (x, z, r) => {
      const h = this.hit;
      this.hit = null;
      if (!h || h.at !== this.ctx.time || Math.hypot(h.x - x, h.z - z) > 3.5) { alarm(x, z, r); return; }
      P.brawls!.afoot!.witness(h.v, h, h.heavy);
    };
  }

  tick() {
    if (this.hit && this.hit.at !== this.ctx.time) this.hit = null;
  }
}
