import type { Ctx } from '../../../core/types.ts';
import { Breaches } from '../people-crimes/breach.ts';
import type { Crime } from '../api.ts';
import type { Breakable } from '../../world/api.ts';
import { clamp } from '../nav.ts';
import { wreckWeight } from '../tolerance/tolerance.ts';
import { knocksReported } from '../peaceful-theft/knocks.ts';
import { onMission } from '../people-soak/mission.ts';

export const damage = (p: Pick<Breakable, 'mass'>) => clamp(1 + (p.mass - 60) / 80, 0.6, 1.5);

export interface VandalDesk {
  readonly level: number;
  readonly indoors: boolean;
  canReport(): boolean;
  incident(crime: Crime, severity: number, x: number, z: number): void;
}

export class Vandal {
  private ctx: Ctx;
  private d: VandalDesk;
  private breaches = new Breaches();

  constructor(ctx: Ctx, desk: VandalDesk) {
    this.ctx = ctx; this.d = desk;
    ctx.events.on('world:prop-broken', (e) => {
      const p = ctx.services.player;
      if (knocksReported() && e.vehicle && p?.mode === 'drive' && e.vehicle === p.vehicle && e.speed > 5) this.broke(e.prop);
    });
  }

  private broke(p: Breakable) {
    const d = this.d;
    if (d.indoors || !d.canReport() || onMission(this.ctx.services.activities)) return;
    const k = this.breaches.add(p, damage(p), this.ctx.time);
    if (k) d.incident('vandalism', wreckWeight(k), p.x, p.z);
  }
}
