import { allows } from '../../../core/peaceful.ts';
import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { FleeOptions, PursueOptions } from '../drivers/api.ts';

type Any = (...a: any[]) => any;
type Bag = Record<string, any>;
type Order = 'pursue' | 'flee';

export const refused: Record<Order, number> = { pursue: 0, flee: 0 };
const chasesAllowed = () => allows('police');

let friendly: { order: Order; v: Vehicle; brisk: boolean } | null = null;
let seated: { brisk: boolean } | null = null;
const leaving = new WeakSet<object>();
const sealed = new WeakSet<Any>();

function seal(o: Bag, name: Order, rule: (inner: Any) => Any) {
  const was = o[name];
  if (typeof was !== 'function' || sealed.has(was)) return;
  let outer = rule(was);
  sealed.add(outer);
  Object.defineProperty(o, name, {
    configurable: false, enumerable: Object.getOwnPropertyDescriptor(o, name)!.enumerable,
    get: () => outer,
    set: (f: Any) => { if (f === outer) return; outer = sealed.has(f) ? f : rule(f); sealed.add(outer); },
  });
}

function calm<T extends PursueOptions | FleeOptions>(order: Order, o: T, brisk: boolean): T {
  if (order === 'pursue') {
    const f = o as PursueOptions;
    f.mode = 'follow'; f.offroad = false;
    delete f.aggression;
  } else {
    delete (o as FleeOptions).tether;
    if (brisk) leaving.delete(o); else leaving.add(o);
  }
  return o;
}

export function calmCrew(crew: object) {
  for (const order of ['pursue', 'flee'] as const) seal(crew, order, (inner) => function (this: unknown, v: Vehicle, at: () => XZ, o?: PursueOptions | FleeOptions) {
    if (chasesAllowed()) return inner.call(this, v, at, o);
    if (friendly?.order !== order || friendly.v !== v) { refused[order]++; return; }
    const { brisk } = friendly;
    friendly = null;
    seated = { brisk };
    try { return inner.call(this, v, at, calm(order, o ?? {}, brisk)); } finally { seated = null; }
  });
}

export function calmDriver(driver: object, style: object) {
  for (const order of ['pursue', 'flee'] as const) seal(driver, order, (inner) => function (this: unknown, at: () => XZ, o?: PursueOptions | FleeOptions) {
    if (chasesAllowed()) return inner.call(this, at, o);
    if (!seated) { refused[order]++; return; }
    const { brisk } = seated;
    seated = null;
    return inner.call(this, at, calm(order, o ?? {}, brisk));
  });
  const d = driver as Bag, urgent = Object.getOwnPropertyDescriptor(d, 'urgent')?.get, run = d.run;
  if (urgent) Object.defineProperty(d, 'urgent', {
    configurable: true,
    get(this: Bag) { return d.order?.mode === 'flee' && leaving.has(d.order.o) ? false : urgent.call(this); },
  });
  if (typeof run === 'function') d.run = function (this: Bag, o: FleeOptions) {
    run.call(this, o);
    if (leaving.has(o)) this.tune(style);
  };
}

interface Seats { driver?(v: Vehicle): unknown }
const taken = (t: Seats, v: Vehicle) => chasesAllowed() || !t.driver || !!t.driver(v);

export function keepCompany(t: Seats & { pursue?(v: Vehicle, target: () => XZ, o?: PursueOptions): void }, v: Vehicle, target: () => XZ, o?: PursueOptions) {
  pass('pursue', v, () => t.pursue?.(v, target, o));
  return taken(t, v);
}

export function driveAway(t: Seats & { flee?(v: Vehicle, from: () => XZ, o?: FleeOptions): void }, v: Vehicle, from: () => XZ, o?: FleeOptions, brisk = false) {
  pass('flee', v, () => t.flee?.(v, from, o), brisk);
  return taken(t, v);
}

function pass(order: Order, v: Vehicle, go: () => void, brisk = false) {
  friendly = { order, v, brisk };
  try { go(); } finally { friendly = null; }
}
