import type { Ctx } from '../../../../../core/types.ts';
import type { Actor } from '../../../../pedestrians/api.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Offence, Person, RealService } from '../../api.ts';

export const OVERRUN = 3;

interface Quarry { readonly guest?: Actor; readonly jog?: { readonly on: boolean } }

const light = (v?: Pick<Vehicle, 'kind'> | null) => v?.kind === 'bike' || v?.kind === 'scooter';

export class Chase {
  private ctx: Ctx;
  private real: RealService;
  private who: Person | null = null;
  private last = -99;
  private gated = new WeakSet<object>();

  constructor(ctx: Ctx, real: RealService) { this.ctx = ctx; this.real = real; }

  update() {
    const q = (this.ctx.services.activities as { flow?: { people?: Quarry } } | undefined)?.flow?.people;
    if (!q?.jog?.on || !q.guest) return;
    const p = this.real.find(q.guest) as Person | null;
    if (!p) return;
    this.who = p; this.last = this.ctx.time;
    if (p.actor) this.gate(p, p.actor);
  }

  reset() { this.who = null; }

  private on(p: Person) { return p === this.who && this.ctx.time - this.last <= OVERRUN; }

  forgives(o: Offence) {
    if (!o.person || !o.byPlayer || !this.on(o.person)) return false;
    const cause = o.cause as string;
    return cause === 'shove' || (cause === 'vehicle' && light(o.vehicle ?? this.ctx.services.player.vehicle));
  }

  private gate(p: Person, a: Actor) {
    const opts = (a as { opts?: { crime?: boolean } }).opts;
    if (!opts || this.gated.has(opts)) return;
    const was = Object.getOwnPropertyDescriptor(opts, 'crime');
    if (!was?.get || !was.configurable) return;
    const crime = was.get;
    this.gated.add(opts);
    Object.defineProperty(opts, 'crime', { ...was, get: () => !(this.on(p) && light(this.ctx.services.player.vehicle)) && crime.call(opts) });
  }
}
