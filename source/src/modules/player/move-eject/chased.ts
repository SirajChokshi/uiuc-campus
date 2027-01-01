import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

interface Bout { readonly state: string }
interface Inside {
  takedown?: { of?(v: Vehicle): Bout | null };
  vehicles?: { life?: { lives?: { get?(v: Vehicle): { hold?: string | null; rules?: { scale?: number } | null } | undefined } } };
}

export class Shelter {
  private ctx: Ctx;
  private car: Vehicle | null = null;
  private was = true;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private bout(v: Vehicle) { return (this.ctx.services as unknown as Inside).takedown?.of?.(v) ?? null; }

  watch(v: Vehicle) {
    if (this.bout(v)) return;
    this.car = v; this.was = !!this.ctx.services.spareGlass?.sheltered(v);
  }

  keeps(v: Vehicle) {
    if (!this.ctx.services.spareGlass?.sheltered(v)) return false;
    const b = this.bout(v);
    if (!b || this.car !== v || this.was) return true;
    if (b.state !== 'free' && b.state !== 'shaken') return true;
    const l = (this.ctx.services as unknown as Inside).vehicles?.life?.lives?.get?.(v);
    return !l || !!l.hold || l.rules?.scale === 0;
  }
}
