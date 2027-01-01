import { borrowed, borrowing, mayBorrow } from '../../../core/peaceful-borrow/borrow.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { borrows, hasKeys, mayDrive } from '../../vehicles/peaceful-entry/keys.ts';
import type { Car } from '../../vehicles/vehicle.ts';

export const borrowedRide = (v: Vehicle | null | undefined) => !!v && (borrowed(v) ? mayBorrow(v) : borrows(v as Car));

export const lentRide = (v: Vehicle) => borrowing() && !borrowed(v) && hasKeys(v as Car) && mayDrive(v as Car);

export function openRide(ctx: Ctx, v: Vehicle) {
  if ((v as { enterable?: boolean }).enterable === false || ctx.services.vehicles?.status?.(v)?.locked) return false;
  return lentRide(v) || borrowedRide(v);
}

export function freeVeo(rides: unknown) {
  const r = rides as { ride?: { v: Vehicle } | null; mine?(v: Vehicle): boolean; mounted?(v: Vehicle, stolen: boolean): void; settle?(...a: never[]): void; cancel?(): void } | undefined;
  const mine = r?.mine;
  if (!r || typeof mine !== 'function' || guarded.has(r)) return;
  guarded.add(r);
  const { mounted, settle } = r;
  const drop = () => { if (borrowed(r.ride?.v)) r.cancel?.(); };
  r.mine = (v) => !borrowed(v) && mine.call(r, v) && (!borrowing() || hasKeys(v as Car));
  if (mounted) r.mounted = (v, stolen) => { drop(); mounted.call(r, v, stolen); drop(); };
  if (settle) r.settle = (...a) => { if (borrowed(r.ride?.v)) drop(); else settle.apply(r, a); };
}

const ENTER = /^(?:Drive|Ride|Flip over and drive) /;
export function borrowPrompt(ctx: Ctx, label: string) {
  const vs = ctx.services?.vehicles as (Ctx['services']['vehicles'] & { life?: { label?(v: Vehicle): string } }) | undefined, v = vs?.offered;
  return !!v && ENTER.test(label) && (borrowedRide(v) || lentRide(v)) && vs!.life?.label?.(v) === label;
}

let depth = 0;
const guarded = new WeakSet<object>(), wrapped = new WeakSet<object>();
const spared = new Set<Vehicle>();

function inMission<T>(f: () => T): T {
  depth++;
  try { return f(); } finally { depth--; }
}

function wrap(o: object | undefined, k: string) {
  const r = o as Record<string, unknown> | undefined, was = r?.[k];
  if (!r || typeof was !== 'function' || wrapped.has(was)) return;
  const now = function (this: unknown, ...a: unknown[]) {
    depth++;
    try { return (was as (...a: unknown[]) => unknown).apply(this, a); } finally { depth--; }
  };
  wrapped.add(now);
  r[k] = now;
}

function makeRoom(vs: Ctx['services']['vehicles'], x: number, z: number) {
  for (const v of spared) {
    if (!vs.all.includes(v) || v.driver === 'player') { spared.delete(v); continue; }
    if (Math.hypot(v.position.x - x, v.position.z - z) > 5) continue;
    spared.delete(v);
    for (const d of [8, 12, 16]) {
      const s = vs.findSpawnSpot?.(v.kind, v.position.x + Math.cos(v.yaw) * d, v.position.z - Math.sin(v.yaw) * d, { radius: 15, yaw: v.yaw });
      if (!s || Math.hypot(s.x - x, s.z - z) < 6) continue;
      v.place(s.x, s.y, s.z, s.yaw, 0);
      break;
    }
  }
}

function keepBorrowed(ctx: Ctx) {
  const vs = ctx.services?.vehicles;
  if (vs && !guarded.has(vs) && typeof vs.remove === 'function') {
    guarded.add(vs);
    const remove = vs.remove, spawn = vs.spawn;
    vs.remove = function (this: typeof vs, v: Vehicle) {
      if (depth > 0 && borrowed(v)) { spared.add(v); return; }
      remove.call(this, v);
    };
    if (typeof spawn === 'function') vs.spawn = function (this: typeof vs, kind: VehicleKind, x: number, z: number, yaw: number, o?: SpawnOpts) {
      if (depth > 0 && spared.size) makeRoom(this, x, z);
      return spawn.call(this, kind, x, z, yaw, o);
    };
  }
  const t = ctx.services?.traffic;
  if (t?.adopt && !guarded.has(t)) {
    guarded.add(t);
    const adopt = t.adopt;
    t.adopt = function (this: typeof t, v: Vehicle) { return depth > 0 && borrowed(v) ? false : adopt.call(this, v); };
  }
}

const RUNS = ['launch', 'begin', 'update', 'tick', 'enterStep', 'advance', 'end', 'win', 'abandon', 'start', 'lendEarly', 'travel', 'dropLoaners', 'deliver'];
const SESSION = ['call', 'close', 'leaveStep', 'enterStep', 'tick'];

export function keepBorrowedRides(director: unknown, ctx: Ctx | undefined) {
  if (!borrowing() || !director || !ctx || guarded.has(director)) return;
  guarded.add(director);
  const d = director as { packs?: { veoProbe?: unknown }[]; run?: { session?: object } | null; host?: { d?: { keep?(v: Vehicle): void } } } & Record<string, unknown>;
  const session = () => {
    for (const k of SESSION) wrap(d.run?.session, k);
    if (d.packs) for (const q of d.packs) if (q.veoProbe) freeVeo(q.veoProbe);
    const host = d.host?.d, keep = host?.keep;
    if (host && keep && !guarded.has(host)) {
      guarded.add(host);
      host.keep = (v) => { if (!borrowed(v)) keep(v); };
    }
  };
  session();
  keepBorrowed(ctx);
  for (const k of RUNS) {
    const was = d[k];
    if (typeof was !== 'function') continue;
    const now = function (this: unknown, ...a: unknown[]) {
      keepBorrowed(ctx);
      session();
      try { return inMission(() => (was as (...a: unknown[]) => unknown).apply(this, a)); } finally { session(); if (!depth) spared.clear(); }
    };
    wrapped.add(now);
    d[k] = now;
  }
}
