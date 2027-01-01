import type { Ctx } from '../../../core/types.ts';
import type {} from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { pedHitSeverity } from '../wanted.ts';

const light = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export class Riders {
  private ctx: Ctx;
  private thrown = new Map<number, number>();

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    ctx.events.on('traffic:handover', ({ vehicle: v, reason }) => {
      if (reason !== 'hit' || !light(v) || v.owner !== 'traffic' || v.unoccupied) return;
      for (const [id, t] of this.thrown) if (ctx.time - t > 1) this.thrown.delete(id);
      this.thrown.set(v.id, ctx.time);
    });
  }

  struck(me: Vehicle, other: Vehicle, speed: number, toward: number, closing: number): number | null {
    if (!light(other) || other.unoccupied) return null;
    const t = this.thrown.get(other.id);
    this.thrown.delete(other.id);
    if (other.driver !== 'ai' && (t === undefined || this.ctx.time - t > 0.5)) return null;
    return pedHitSeverity(speed * Math.min(1, Math.max(0, closing) / (toward || 1)), light(me));
  }
}
