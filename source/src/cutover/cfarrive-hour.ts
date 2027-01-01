
import { onTripHour } from '../core/seamless/cfarrive-clock.ts';
import { lockOf } from '../core/seamless/lock.ts';
import { intentOf } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import type { Any, Engine } from './api.ts';

export const KEPT = 20000, AHEAD = 120000;
const THERE = 20;

interface Owed { hour: () => number; during?: string; until: number; moved: boolean }

export class TripHour {
  readonly stats = { moved: 0 };
  private ctx: Ctx;
  private app: Any;
  private owed: Owed | null = null;

  constructor(ctx: Ctx, e: Engine) {
    this.ctx = ctx; this.app = e.app;
    onTripHour((hour, during) => {
      const o: Owed = (this.owed = { hour, during, until: performance.now() + (during ? AHEAD : KEPT), moved: false });
      return () => { if (this.owed === o) this.owed = null; return o.moved; };
    });
    const settle = e.settle.bind(e);
    e.settle = (x, z) => {
      if (this.owed) try { this.move(x, z); } catch (err) { console.warn('[cfarrive]', err); }
      return settle(x, z);
    };
  }

  static of(ctx: Ctx, e: Engine | null) {
    return e && (e.app as Any)?.envlink?.tick && ctx.services.env ? new TripHour(ctx, e) : null;
  }

  private move(x: number, z: number) {
    const o = this.owed!, S: Any = this.ctx.services, p = S.player?.position;
    if (!covered() || intentOf(this.ctx, x, z) || S.interiors?.inside || !p || Math.hypot(p.x - x, p.z - z) > THERE) return;
    if (o.during && !lockOf(this.ctx).holders.includes(o.during)) return;
    this.owed = null;
    if (performance.now() > o.until) return;
    S.env.setTime(o.hour());
    o.moved = true; this.stats.moved++;
    this.app.envlink.tick(0);
  }
}
