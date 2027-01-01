
import type { Ctx } from '../../../../core/types.ts';
import type { Dents } from '../../dents.ts';
import type { Car } from '../../vehicle.ts';
import { chaseOf } from '../limp/chase.ts';

const AFTER = 10;
const KEEPERS = new Set(['activities', 'police']);

interface Services { activities?: { active?: unknown }; traffic?: { driver?(v: Car): unknown } }

export class TopUps {
  private ctx: Ctx;
  private until = -Infinity;
  private mending = false;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const bus = ctx.events as unknown as { on?(name: string, fn: (e: { vehicle: Car }) => void): unknown } | undefined;
    bus?.on?.('activity:end', () => { this.until = (ctx.time ?? 0) + AFTER; });
  }

  holds(d: Dents) {
    const v = d.wreck?.car;
    if (!v || this.mending) return false;
    const S = this.ctx.services as Services | undefined;
    if (S?.activities?.active || (this.ctx.time ?? 0) < this.until || KEEPERS.has(v.owner) || chaseOf(this.ctx, v)) return true;
    return v.driver === 'ai' && !!S?.traffic?.driver?.(v);
  }

  mend(fn: () => void) {
    this.mending = true;
    try { fn(); } finally { this.mending = false; }
  }
}
