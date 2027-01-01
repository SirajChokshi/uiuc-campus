
import type { Ctx } from '../../../core/types.ts';
import type { Crime } from '../api.ts';

export const BEAT = 2;
const TRIP = 15;

interface Trips { travelling?: boolean; flow?: { going?: boolean } }

export type Hold = 'free' | 'wait' | 'held';

export class Deferral {
  private ctx: Ctx;
  private carried = false;
  private trip = 0;
  private kept: Crime[] = [];
  private back = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    ctx.events.on('activity:start', () => { this.carried = true; this.trip = 0; });
  }

  private get off() { return !!this.ctx.services.police?.suspended; }

  private get moving() {
    const A = this.ctx.services.activities as unknown as Trips | undefined;
    return !!(A?.travelling || A?.flow?.going);
  }

  began() { this.carried = false; this.trip = 0; }

  check(dt: number): Hold {
    const S = this.ctx.services;
    if (S.player.dead) return 'free';
    if (this.off) return this.carried || S.activities?.active ? 'held' : 'free';
    if (this.moving && (this.trip += dt) < TRIP) return 'wait';
    return this.carried && S.player.mode === 'locked' ? 'wait' : 'free';
  }

  keep(crimes: readonly Crime[]) {
    for (const k of crimes) if (this.kept.length < 3) this.kept.push(k);
    this.back = 0;
  }

  get waiting() { return this.kept.length > 0; }

  due(dt: number, open: boolean): Crime[] | null {
    if (!this.kept.length) return null;
    if (!open || this.off || this.moving) { this.back = 0; return null; }
    return (this.back += dt) < BEAT ? null : this.take();
  }

  take() { const k = this.kept; this.kept = []; this.back = 0; return k; }
}
