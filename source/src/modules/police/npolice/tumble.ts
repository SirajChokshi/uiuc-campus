import type { Ctx } from '../../../core/types.ts';
import type {} from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const light = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export class Tumbles {
  private ctx: Ctx;
  private struck = new Map<number, number>();

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    ctx.events.on('traffic:handover', ({ vehicle: v, reason }) => {
      if (reason !== 'hit' || v.driver !== 'ai' || v.unoccupied) return;
      for (const [id, t] of this.struck) if (ctx.time - t > 1) this.struck.delete(id);
      this.struck.set(v.id, ctx.time);
    });
  }

  mishap(me: Vehicle, other: Vehicle) {
    if (!light(me)) return false;
    const now = this.ctx.time;
    if (other.unoccupied || (other.driver !== 'ai' && now - (this.struck.get(other.id) ?? -9) > 0.5)) return true;
    return false;
  }

  bump(me: Vehicle, other: Vehicle) { return light(me) && !light(other); }
}
