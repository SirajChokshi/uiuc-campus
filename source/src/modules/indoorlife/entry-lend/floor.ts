import type { XZ } from '../../../core/data.ts';
import { allows } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { Lodger, Lodging } from '../../pedestrians/entry-lend/api.ts';
import type { Part } from '../casting.ts';
import type { Hall, Place } from '../rooms.ts';
import { atStand } from '../people-hours9/wcs-stand.ts';
import { isBar, temperIn, walks } from './temper.ts';

interface Dwelling { part: Part; place: Place; actor: Actor | null; off: (() => void) | null; left?: boolean }

export interface Keeper<B> {
  bodies(): readonly B[];
  taken(b: B): void;
  back(b: B): void;
}

export function fair(p: Part, place: Place) {
  if (p.role === 'desk' || p.fixed || p.look.outfit === 'police') return false;
  const kind = place.use?.as ?? place.info.kind;
  return kind !== 'kitchen_pro' && !(kind === 'counter' && p.look.outfit === 'staff');
}

export class Scuffles<B extends Dwelling> implements Lodging {
  private hall: Hall; private y: number; private keep: Keeper<B>;
  private bar: boolean;
  private known = new WeakMap<object, Lodger>();
  private end: (() => void) | null = null;
  private ctx: Ctx;

  constructor(ctx: Ctx, hall: Hall, y: number, keep: Keeper<B>) {
    this.ctx = ctx; this.hall = hall; this.y = y; this.keep = keep;
    const st = ctx.services.interiors?.inside;
    this.bar = !!st && (isBar(st.interior?.kind, st.building?.kind) || isBar(st.interior?.name || st.building?.name));
    if (allows('fight') && hall.venue.is !== 'school') this.end = ctx.services.pedestrians?.lodgers?.house(this) ?? null;
  }
  clear() { this.end?.(); this.end = null; }
  has(b: B) { return !!b.actor?.ped && !!this.ctx.services.pedestrians?.lodgers?.roused(b.actor.ped); }

  lodger(ped: Ped): Lodger | null {
    if (!allows('fight')) return null;
    const { x, y, z } = ped.position;
    if (Math.abs(y - this.y) > 1.5) return null;
    for (const b of this.keep.bodies()) {
      if (b.actor ? b.actor.ped !== ped : !b.off || walks(ped) || Math.abs(b.part.at[0] - x) > 0.02 || Math.abs(b.part.at[1] - z) > 0.02) continue;
      if (b.left || !fair(b.part, b.place)) return null;
      const id = b.actor ?? b.off!;
      let l = this.known.get(id);
      if (!l) {
        const P = b.place, room = P.info.room;
        l = { temper: temperIn(P.use?.as ?? P.info.kind, this.bar || P.use?.hours === 'night' || isBar(room.kind, room.name)), gender: b.part.look.gender, role: b.part.look.role, floor: this.y, taken: () => this.keep.taken(b), back: () => this.keep.back(b) };
        this.known.set(id, l);
      }
      return l;
    }
    return null;
  }
  open(x: number, z: number) { return this.hall.W.free([x, z]) && !atStand(x, z, this.y); }
  way(a: XZ, b: XZ) { return this.hall.W.path(a, b, 6000); }
}
