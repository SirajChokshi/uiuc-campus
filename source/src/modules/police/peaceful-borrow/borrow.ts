import { borrowed, borrowing, mayBorrow } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ridersOpenWhen, ridersShow } from '../../vehicles/peaceful-riders/shown.ts';
import { ridersCrewInside, ridersWatchForce } from './inside.ts';

interface Cruiser { v: Vehicle; crew: number }
interface Officer { car: Cruiser | null; state: string }
interface Force {
  cars: Cruiser[];
  cops: Officer[];
  dropCar(c: Cruiser, remove: boolean): void;
  makeCar?(...a: unknown[]): Cruiser | null;
  updateCar(c: Cruiser, dt: number): void;
  onEnter(v: Vehicle, stolen: boolean): void;
  startBust(...a: unknown[]): void;
  boarding?: { drop(o: Officer): void };
  tac?: { bikes?: { riders?: { v: Vehicle; on: boolean }[]; forget?(r: object): void } };
}

const kept = new WeakMap<object, () => void>();

const empty = (v: Vehicle) => (v.owner === 'police' || v.kind === 'police') && v.owner !== 'activities' && v.owner !== 'garage' && mayBorrow(v);

export function ridersOpenBike(v: Vehicle) {
  if (!borrowing()) return;
  ridersShow(v);
  ridersOpenWhen(v, () => (v.driver === 'player' && borrowed(v)) || empty(v));
}

export function ridersPoliceBorrow(ctx: Ctx, host: object) {
  const f = host as Force;
  ridersWatchForce(f);
  if (!borrowing()) return () => {};
  const had = kept.get(f);
  if (had) return had;
  const V = () => ctx.services.vehicles;
  const free = (c: Cruiser) => {
    for (const o of f.cops) if (o.car === c) { f.boarding?.drop(o); o.car = null; if (o.state === 'return') o.state = 'leave'; }
  };
  const release = (c: Cruiser) => {
    free(c);
    f.dropCar(c, false);
    const v = c.v;
    v.siren = false;
    if (v.driver === 'ai') v.driver = 'none';
    v.unoccupied = true;
    if (v.driver === 'none' && v.kinematic) v.setKinematic(false);
    if (v.cabin) v.cabin.partner = null;
    open(v);
  };
  const open = (v: Vehicle) => {
    ridersOpenWhen(v, () => (v.driver === 'player' && borrowed(v)) || empty(v));
    if (V().status?.(v)?.locked) V().setLocked?.(v, false);
  };

  const make = f.makeCar;
  if (make) f.makeCar = (...a) => { const c = make.apply(f, a); if (c) ridersShow(c.v); return c; };
  const drop = f.dropCar, update = f.updateCar, enter = f.onEnter, bust = f.startBust;
  f.dropCar = (c, remove) => {
    if (!borrowed(c.v)) { drop.call(f, c, remove); return; }
    free(c);
    drop.call(f, c, false);
  };
  f.updateCar = (c, dt) => {
    if (borrowed(c.v) || (!ridersCrewInside(c.v) && c.v.driver !== 'player')) { release(c); return; }
    update.call(f, c, dt);
  };
  f.onEnter = (v, stolen) => {
    if (!borrowed(v)) { enter.call(f, v, stolen); return; }
    const c = f.cars.find((k) => k.v === v);
    if (c) release(c);
  };
  if (typeof bust === 'function') f.startBust = (...a) => { if (!borrowed(ctx.services.player.vehicle)) bust.apply(f, a); };
  ctx.events.on('vehicle:enter', (e) => {
    if (!borrowed(e.vehicle)) return;
    const c = f.cars.find((k) => k.v === e.vehicle);
    if (c) release(c);
  });

  let scan = 0;
  const tend = () => {
    for (const c of f.cars) ridersShow(c.v);
    for (const o of f.cops) if (o.car && borrowed(o.car.v)) free(o.car);
    for (const c of f.cars.slice()) if (borrowed(c.v) || (!ridersCrewInside(c.v) && c.v.driver !== 'player')) release(c);
    const bikes = f.tac?.bikes;
    if (bikes?.riders) for (const r of bikes.riders) ridersShow(r.v);
    if (bikes?.riders) for (const r of bikes.riders.slice()) if (borrowed(r.v)) bikes.forget?.(r);
    if (--scan > 0) return;
    scan = 10;
    for (const v of V().all) if (empty(v)) open(v);
  };
  kept.set(f, tend);
  return tend;
}
