import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { seatsOf } from '../cabby-cars/rules.ts';
import * as L from '../packs/garage/ledger.ts';
import { ownCar } from './booked.ts';

interface Shelf<S> {
  readonly save: L.Save;
  readonly out: { car: L.Owned; v: Vehicle } | null;
  deliver(c: L.Owned, s: S | null, fix?: boolean): Vehicle | null;
  chose?(c: L.Owned): void;
  readonly callable?: boolean;
  stow?(): void;
}

export const FREE_CAR = 1_000_000;
export const FREE_NAME = 'Everyday car';
export const savedCar = (id: number) => id !== FREE_CAR;

const fits = (v: Vehicle | null) => !v || seatsOf(v.kind, v.cabin ? v.cabin.seats.length - 1 : undefined) > 0;

export function freeCarFits(ctx: Ctx, garage?: Shelf<never>) {
  const own = ownCar(ctx);
  if (!own || !fits(own.car)) return false;
  return !own.car || !garage?.out || !own.is?.(garage.out.v);
}

export function withFreeCar<S>(ctx: Ctx, garage: Shelf<S> | undefined, spare: Shelf<S>): Shelf<S> {
  const free: L.Owned = { ...L.makeCar(FREE_CAR, L.modelOf('sports') ?? L.STARTER), paint: '#e2571e', paid: 0 };
  const save: L.Save = { cars: [free], next: 1, last: FREE_CAR, club: false };
  let last = garage?.save.last, onFree = !garage?.out, out: Shelf<S>['out'] = null, sat: Vehicle | null | undefined;
  const shelf = () => (garage?.save.cars.length ? garage : spare);
  const car = () => {
    const v = ownCar(ctx)?.car ?? null;
    if (v && L.modelOf(v.kind)) free.kind = v.kind;
    free.health = v ? v.health : 100;
    return v && ctx.services.vehicles.all.includes(v) ? v : null;
  };
  const others = () => {
    const o = shelf().out;
    return o && ctx.services.vehicles.all.includes(o.v) ? o : null;
  };
  return {
    get save() {
      car();
      const g = shelf().save;
      if (garage?.save.last !== last) { last = garage?.save.last; if (garage?.out) onFree = false; }
      save.cars = [free, ...g.cars];
      save.last = onFree ? FREE_CAR : g.last;
      save.club = g.club; save.cover = g.cover;
      return save;
    },
    get out() {
      const v = car(), g = others(), seated = ctx.services.player?.vehicle;
      if (sat !== seated) {
        sat = seated;
        if (v && seated === v) onFree = true;
        else if (g && seated === g.v) onFree = false;
      }
      if (!v) return g;
      if (!onFree && g) return g;
      if (out?.v !== v) out = { car: free, v };
      return out;
    },
    chose(c) { onFree = c === free; sat = ctx.services.player?.vehicle; },
    get callable() { return !onFree && !!garage?.callable && !!garage.stow; },
    stow() { if (!onFree) garage?.stow?.(); },
    deliver(c, s, fix) {
      if (c !== free) {
        const v = shelf().deliver(c, s, fix);
        if (v) { onFree = false; last = garage?.save.last; sat = ctx.services.player?.vehicle; }
        return v;
      }
      const own = ownCar(ctx) as (ReturnType<typeof ownCar> & { fetch?(fix: boolean, move: boolean): boolean }) | null;
      if (!own) return null;
      try {
        if (own.fetch && own.car) { if (!own.fetch(!!fix, !!s)) return null; }
        else if (fix && own.car) { if (!own.recover()) return null; }
        else if ((s || !own.car) && !own.call()) return null;
      } catch (e) { console.warn('[cabby] free car', e); return null; }
      const v = car();
      if (!v) return null;
      onFree = true; sat = ctx.services.player?.vehicle;
      return v;
    },
  };
}
