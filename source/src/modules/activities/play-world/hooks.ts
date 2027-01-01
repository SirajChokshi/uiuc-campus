import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Area, Clearing, Watchers } from './api.ts';
import { along, inside } from './area.ts';
import { holdParking } from './ground.ts';

type Off = () => void;
type PedArea = { x: number; z: number; r: number } | { path: readonly XZ[]; r: number };
export interface Adopted { readonly ped: Ped; release(): Actor | null }
interface TrafficHooks { zone?(a: Area, o: { share?: number; closed?: boolean }): Off; adopt?(v: Vehicle): boolean }
interface CarHooks { reserve?(a: Area): Off; parkingReady?(x: number, z: number, r?: number): boolean }
interface BusHooks { avoid?(a: Area): Off }
interface PedHooks { keepOut?(x: number, z: number, r: number, o?: Watchers): Off; keepOutArea?(a: PedArea): Off; densityIn?(a: PedArea, share: number): Off; adopt?(a: Actor): Adopted | null }

const hooks = (ctx: Ctx) => ({
  traffic: ctx.services.traffic as (Ctx['services']['traffic'] & TrafficHooks) | undefined,
  cars: ctx.services.vehicles as (Ctx['services']['vehicles'] & CarHooks) | undefined,
  buses: ctx.services.transit as (Ctx['services']['transit'] & BusHooks) | undefined,
  peds: ctx.services.pedestrians as (Ctx['services']['pedestrians'] & PedHooks) | undefined,
});
const pedArea = (a: Area): PedArea => ('at' in a ? { x: a.at[0], z: a.at[1], r: a.r } : { path: a.path.map((p): XZ => [p[0], p[1]]), r: a.r });

export function offered(ctx: Ctx) {
  const h = hooks(ctx);
  return { traffic: !!h.traffic?.zone, cars: !!h.cars?.reserve, buses: !!h.buses?.avoid, peds: !!h.peds?.densityIn };
}

export interface Cleared { off: Off;   tend?(): void }

export function clearArea(ctx: Ctx, a: Area, c: Clearing, seen: (p: XZ, r?: number) => boolean): Cleared {
  const asked = c;
  const h = hooks(ctx), offs: Off[] = [], tends: (() => void)[] = [];
  const closed = c.traffic === 'closed';
  const spots = along(a, 25);
  const each = (fn: (v: Vehicle) => void) => {
    const done = new Set<Vehicle>();
    for (const p of spots) for (const v of h.cars?.near(p[0], p[1], a.r + ('at' in a ? 0 : 13)) ?? []) {
      if (done.has(v) || !inside(a, [v.position.x, v.position.z])) continue;
      done.add(v); fn(v);
    }
  };
  const hidden = (v: Vehicle) => v.driver !== 'player' && !seen([v.position.x, v.position.z], 3);

  if (c.parked && h.cars) {
    if (h.cars.reserve) offs.push(h.cars.reserve(a));
    else { const g = holdParking(ctx, a, seen); offs.push(g.off); tends.push(g.tend!); }
  }
  if (c.traffic !== undefined && c.traffic !== 1 && h.traffic) {
    if (h.traffic.zone) offs.push(h.traffic.zone(a, closed ? { closed: true } : { share: c.traffic as number }));
    else if (closed || c.traffic === 0) each((v) => { if (v.owner === 'traffic' && hidden(v)) h.traffic!.clear?.(v.position.x, v.position.z, 1); });
  }
  if ((c.buses ?? closed) && h.buses?.avoid) offs.push(h.buses.avoid(a));
  const people = c.people ?? (c.watchers ? 0 : undefined);
  if (people !== undefined && people !== 1 && h.peds) {
    const P = h.peds, c = { people, watchers: asked.watchers };
    if (c.people <= 0 && c.watchers && P.keepOut) for (const p of along(a, Math.max(10, a.r * 1.5)).slice(0, 24)) offs.push(P.keepOut(p[0], p[1], Math.min(60, a.r), c.watchers));
    else if (c.people <= 0 && P.keepOutArea) offs.push(P.keepOutArea(pedArea(a)));
    else if (P.densityIn) offs.push(P.densityIn(pedArea(a), c.people));
    else if (c.people <= 0 && P.keepOut) for (const p of along(a, Math.max(10, a.r * 1.5)).slice(0, 24)) offs.push(P.keepOut(p[0], p[1], Math.min(60, a.r)));
  }
  const tend = tends.length ? () => { for (const t of tends) t(); } : undefined;
  tend?.();
  return { off: () => { for (const f of offs.splice(0)) f(); }, tend };
}

export const adoptCar = (ctx: Ctx, v: Vehicle) => !!hooks(ctx).traffic?.adopt?.(v);
export const adoptPerson = (ctx: Ctx, a: Actor) => hooks(ctx).peds?.adopt?.(a) ?? null;
export const parkingReady = (ctx: Ctx, p: XZ, r = 30) => hooks(ctx).cars?.parkingReady?.(p[0], p[1], r) ?? true;
