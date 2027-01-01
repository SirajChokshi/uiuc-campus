import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Cabin, CabinSeat, Vehicle } from '../../vehicles/api.ts';
import { mayBeStolen, policeMatters } from './index.ts';

export interface OwnCar { readonly car: Vehicle | null; call(): boolean; recover(): boolean; is(v: Vehicle | null | undefined): boolean }

interface Life {
  taking?(v: Vehicle): void;
  entered?(v: Vehicle, stolen: boolean): void;
  board?(v: Vehicle): void;
  label?(v: Vehicle): string;
  kept?(v: Vehicle): boolean;
  ousted?: boolean;
  lives?: { get?(v: Vehicle): { leaving?: number; hold?: unknown; rules?: unknown } | undefined };
  breakIns?: { board?(v: Vehicle): boolean; label?(v: Vehicle): string | null };
}
type Fleet = Ctx['services']['vehicles'] & { life?: Life; own?: OwnCar | null };

const booked = new WeakSet<object>(), own = new WeakSet<object>(), guarded = new WeakSet<object>(), wraps = new WeakSet<object>();
const boarding = new WeakMap<object, (v: Vehicle) => void>();

export const isBooked = (v: Vehicle | null | undefined) => !!v && v.owner !== 'own' && (booked.has(v) || v.owner === 'cabby');
export const ownCar = (ctx: Ctx): OwnCar | null => {
  const o = mayBeStolen() ? null : (ctx.services.vehicles as Fleet | undefined)?.own;
  return o && typeof o.call === 'function' && typeof o.recover === 'function' ? o : null;
};
const mine = (ctx: Ctx, v: Vehicle) => own.has(v) || v.owner === 'garage' || v.owner === 'own' || !!ownCar(ctx)?.is?.(v);
export const theftOf = (v: Vehicle, ctx?: Ctx) => mayBeStolen() || !(isBooked(v) || own.has(v) || (!!ctx && mine(ctx, v)));

export function keepBooked(ctx: Ctx, v: Vehicle) {
  if (mayBeStolen()) return;
  booked.add(v);
  guard(ctx);
  ctx.services.vehicles?.setLocked?.(v, true, { hidden: true });
  wrap(v.doors, 'use', (use) => function (this: NonNullable<Vehicle['doors']>, seat: Parameters<typeof use>[0], o?: Parameters<typeof use>[1]) {
    return seat === 'driver' && isBooked(v) ? null : use.call(this, seat, o);
  });
}

export function keepOwn(ctx: Ctx, v: Vehicle) {
  if (mayBeStolen()) return;
  own.add(v);
  guard(ctx);
}

function wrap<T extends object, K extends keyof T>(o: T | undefined, k: K, make: (was: NonNullable<T[K]>) => T[K]) {
  const was = o?.[k];
  if (!o || typeof was !== 'function' || wraps.has(was)) return;
  const now = make(was);
  o[k] = now;
  wraps.add(now as object);
}

export function guard(ctx: Ctx, board?: (v: Vehicle) => void) {
  if (mayBeStolen()) return;
  if (board) boarding.set(ctx, board);
  const V = ctx.services.vehicles as Fleet | undefined, life = V?.life;
  wrap(V, 'enter', (enter) => function (this: Fleet, v: Vehicle) {
    if (isBooked(v)) { boarding.get(ctx)?.(v); return false; }
    if (!v || !mine(ctx, v)) return enter.call(this, v);
    const was = v.driver, l = this.life?.lives?.get?.(v);
    if (was === 'ai') v.driver = 'none';
    if (l?.leaving) l.leaving = 0;
    if (this.life) this.life.ousted = false;
    let ok = false;
    try { ok = enter.call(this, v); } finally { if (!ok && was === 'ai' && v.driver === 'none') v.driver = 'ai'; }
    return ok;
  });
  wrap(V, 'setLocked', (lock) => function (this: Fleet, v: Vehicle, on: boolean, o?: Parameters<typeof lock>[2]) {
    if (isBooked(v)) lock.call(this, v, true, { hidden: true });
    else lock.call(this, v, on, o);
  });
  wrap(life, 'board', (go) => function (this: Life, v: Vehicle) {
    if (isBooked(v)) { boarding.get(ctx)?.(v); return; }
    go.call(this, v);
  });
  wrap(life, 'entered', (entered) => function (this: Life, v: Vehicle, stolen: boolean) {
    if (theftOf(v, ctx)) { entered.call(this, v, stolen); return; }
    this.ousted = false;
    entered.call(this, v, false);
  });
  wrap(life, 'label', (label) => function (this: Life, v: Vehicle) {
    const said = label.call(this, v);
    return theftOf(v, ctx) || !said.startsWith('Steal ') ? said : `Drive ${said.slice(6)}`;
  });
  wrap(life, 'kept', (kept) => function (this: Life, v: Vehicle) {
    if (!isBooked(v) || v.owner !== 'vehicles' || v.driver !== 'none') return kept.call(this, v);
    const l = this.lives?.get?.(v);
    return !!l?.hold || !!l?.rules;
  });
  wrap(life?.breakIns, 'board', (go) => function (this: NonNullable<Life['breakIns']>, v: Vehicle) { return theftOf(v, ctx) && go.call(this, v); });
  wrap(life?.breakIns, 'label', (label) => function (this: NonNullable<Life['breakIns']>, v: Vehicle) { return theftOf(v, ctx) ? label.call(this, v) : null; });
  const E = ctx.events;
  if (E?.emit && !guarded.has(E)) {
    guarded.add(E);
    const emit = E.emit;
    E.emit = function (name, e) {
      if (name === 'vehicle:enter') {
        const q = e as { vehicle: Vehicle; stolen: boolean };
        if (q.stolen && !theftOf(q.vehicle, ctx)) q.stolen = false;
      }
      return emit.call(this, name, e);
    };
  }
}

export function boardWithF(ctx: Ctx, board: Interaction) {
  if (mayBeStolen()) return;
  const f: Interaction = { ...board, action: 'vehicle', priority: 7, enabled: () => board.enabled?.() ?? true, run: () => board.run() };
  ctx.interactions.add(f);
  return f;
}

export function fareSeat(cabin: Cabin | undefined, seat: CabinSeat | null, who: object): CabinSeat | null {
  if (!cabin || !seat || seat.index !== 0 || mayBeStolen()) return seat;
  const others = cabin.seats.filter((s) => s.index !== 0).sort((a, b) => Number(b.rear) - Number(a.rear));
  const other = others.find((s) => cabin.shift?.(who, s));
  if (other) return other;
  cabin.release(who);
  return null;
}

export function ignorePolice(rides: object, ctx: Ctx) {
  if (policeMatters() && mayBeStolen()) return;
  const S = ctx.services, police = new Proxy({} as NonNullable<typeof S.police>, {
    get: (_, k) => {
      if (k === 'level') return 0;
      const v = Reflect.get(S.police!, k);
      return typeof v === 'function' ? v.bind(S.police) : v;
    },
  });
  let fleet: Fleet | undefined, seenFleet: Fleet | undefined;
  const vehicles = () => {
    const V = S.vehicles as Fleet;
    if (V === fleet) return seenFleet;
    fleet = V;
    const status = (v: Vehicle) => { const s = V.status!(v); return s?.locked && booked.has(v) ? { ...s, locked: false } : s; };
    const bound = new Map<unknown, unknown>();
    seenFleet = V && new Proxy(V, {
      get: (t, k) => {
        if (k === 'status' && t.status) return status;
        const f = Reflect.get(t, k);
        if (typeof f !== 'function') return f;
        if (!bound.has(f)) bound.set(f, f.bind(t));
        return bound.get(f);
      },
      set: (t, k, v) => Reflect.set(t, k, v),
    });
    return seenFleet;
  };
  const seen = new Proxy(S, {
    get: (t, k) => {
      if (k === 'police' && t.police && !policeMatters()) return police;
      if (k === 'vehicles' && !mayBeStolen()) return vehicles();
      return Reflect.get(t, k);
    },
  });
  Object.defineProperty(rides, 'S', { get: () => seen, configurable: true });
}
