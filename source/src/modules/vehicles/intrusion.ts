
import { intrusionOf, VEHICLES, type Rooms } from '../../core/intrusion.ts';
import type { Ctx } from '../../core/types.ts';
import type { Car } from './vehicle.ts';

const INDOOR = new Set(['interiors', 'indoorlife', 'homes']);

interface Fleet { readonly all: readonly Car[]; readonly current: Car | null; rest(v: Car): void }

export class Sheltered {
  private ctx: Ctx;
  private fleet: Fleet;
  private hidden = new Set<Car>();
  rooms: Rooms | null = null;

  constructor(ctx: Ctx, fleet: Fleet) {
    this.ctx = ctx; this.fleet = fleet;
    intrusionOf(ctx).join('vehicles', (r) => this.sweep(r));
  }

  private out(v: Car, R: Rooms) {
    const p = v.position, s = v.size;
    if (!R.near(p.x, p.y, p.z, s.y, s.z + 6)) return false;
    if (v === this.fleet.current || v.driver === 'player' || v === this.ctx.services.player?.vehicle || v.indoor || INDOOR.has(v.owner)) return false;
    const lead = Math.max(-4, Math.min(4, v.speed * 0.25)) / 2;
    return R.intrudes(VEHICLES, p.x - Math.sin(v.yaw) * lead, p.y, p.z - Math.cos(v.yaw) * lead, s.x, s.y, s.z + Math.abs(lead) * 2, v.yaw);
  }

  sweep(R: Rooms | null) {
    this.rooms = R;
    for (const v of this.hidden) if (!R || !v.alive || !this.out(v, R)) this.show(v);
    if (R) for (const v of this.fleet.all) if (this.hidden.has(v) || this.out(v, R)) this.hide(v);
    return this.hidden.size;
  }

  arrived(v: Car) { if (this.rooms && this.out(v, this.rooms)) this.hide(v); }

  private hide(v: Car) {
    if (v.chassis && v.driver === 'none') this.fleet.rest(v);
    if (!v.sheltered) { v.sheltered = true; v.object.visible = false; }
    this.hidden.add(v);
    if (v.body?.isEnabled()) v.body.setEnabled(false);
  }

  show(v: Car) {
    if (!this.hidden.delete(v)) return;
    v.sheltered = false; v.object.visible = true;
    if (v.body?.isValid()) { v.body.setEnabled(true); v.snap = true; }
  }
}
