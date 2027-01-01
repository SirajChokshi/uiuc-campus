import { rideOwner } from '../../../../core/hillclimb/gpuloss/glrecover-owners.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Car } from '../../vehicle.ts';
import type { Wreck } from '../state.ts';

interface Noted { w: Wreck | null; rev: number; health: number }

export class Autosave {
  private ctx: Ctx;
  private record: (v: Car) => Wreck | null;
  private noted = new Map<Car, Noted>();
  private busy = false;
  private off = false;

  constructor(ctx: Ctx, record: (v: Car) => Wreck | null) {
    this.ctx = ctx; this.record = record;
    const st = ctx.state;
    if (typeof st?.save !== 'function') return;
    const save = st.save, reset = st.reset;
    st.save = () => { this.flush(); save.call(st); };
    if (typeof reset === 'function') st.reset = () => { this.off = true; reset.call(st); };
  }

  watch(v: Car) {
    if (!this.noted.has(v) && rideOwner(this.ctx, v.owner)) this.noted.set(v, { w: null, rev: 0, health: 100 });
  }

  private flush() {
    if (this.busy || this.off) return;
    this.busy = true;
    try {
      const mine = (this.ctx.services?.vehicles as { current?: Car | null } | undefined)?.current;
      if (mine) this.watch(mine);
      for (const [v, n] of this.noted) {
        if (v.alive === false) { this.noted.delete(v); continue; }
        const w = this.record(v), rev = w?.rev ?? 0;
        if (w === n.w && rev === n.rev && v.health === n.health) continue;
        n.w = w; n.rev = rev; n.health = v.health;
        rideOwner(this.ctx, v.owner)?.keep();
      }
    } catch (e) { console.warn('[wreck] save', e); } finally { this.busy = false; }
  }
}
