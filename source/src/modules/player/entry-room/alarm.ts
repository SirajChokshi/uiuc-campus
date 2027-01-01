import type { Ctx } from '../../../core/types.ts';
import type { SoundHandle } from '../../audio/api.ts';
import { borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import type { Vehicle } from '../../vehicles/api.ts';

const RINGS = 6, QUIET = 25;

export const fitted = (v: Vehicle) => v.owner === 'vehicles' && v.kind !== 'police' && v.kind !== 'taxi' && (Math.imul(v.id + 7, 2654435761) >>> 16) % 2 === 0;

export class CarAlarm {
  private ctx: Ctx;
  private v: Vehicle | null = null;
  private loop: SoundHandle | null = null;
  private left = 0; private t = 0;
  private again = -1;
  private rung = new WeakSet<Vehicle>();
  private lights = false;
  always = false;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  get ringing() { return this.v; }

  trip(v: Vehicle) {
    const now = this.ctx.time ?? 0;
    if (borrowing() || this.v || v.indicator || v.driver !== 'none' || v.health <= 0) return false;
    if (!this.always && (now < this.again || this.rung.has(v) || !fitted(v))) return false;
    const st = this.ctx.services.vehicles?.status?.(v);
    if (st && (!st.drivable || st.flipped)) return false;
    this.rung.add(v);
    this.v = v; this.left = RINGS; this.t = 0; this.again = now + QUIET; this.lights = !!v.lights;
    this.loop = this.ctx.services.audio?.loop('car_alarm', { at: v.position, volume: 0.5 }) ?? null;
    v.indicator = 'hazard';
    this.ctx.physics?.afterStep?.add(this.step);
    return true;
  }

  private step = (dt: number) => {
    const v = this.v;
    if (!v) return;
    this.t += dt; this.left -= dt;
    const gone = this.ctx.services.vehicles?.all && !this.ctx.services.vehicles.all.includes(v);
    if (this.left <= 0 || gone || v.driver !== 'none' || v.health <= 0) { this.hush(); return; }
    v.lights = (this.t * 2) % 1 < 0.5;
  };

  hush() {
    const v = this.v;
    this.ctx.physics?.afterStep?.delete(this.step);
    if (!v) return;
    this.v = null;
    this.loop?.stop(); this.loop = null;
    if (v.indicator === 'hazard') v.indicator = null;
    if (v.driver === 'none') v.lights = this.lights;
  }
}
