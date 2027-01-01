import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { PackHost } from '../../packs.ts';
import { local, type Route } from '../../packs/roadtrips/routes.ts';
import { dressed } from '../../packs/roadtrips/trip.ts';
import { kit } from '../../plan.ts';
import { bayAt } from '../../play-remix/exam/bay.ts';
import { across, spotAt, type Spot } from '../../play-remix/exam/layout.ts';
import { rngFrom, type Sites } from '../../sites.ts';
import type { Area } from '../api.ts';
import { TripWorld, type CarWant, type Want } from './cast.ts';

const FLEET: Partial<Record<Spot['id'], { kind: VehicleKind; color: string; lead: number }>> = {
  jam: { kind: 'van', color: '#e07b1f', lead: 0 },
  chase: { kind: 'hatchback', color: '#c0392b', lead: 30 },
};
const place = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;

export const examiner = (ctx: Ctx, at: XZ, yaw: number): Want => ({ look: dressed(ctx, { seed: 8123, outfit: 'casual', shirt: '#5a6b7d', backpack: false }, 'male', /professor/), at, yaw, rider: true });

export function stretch(r: Route, a: number, b: number, rad: number, off?: number): Area {
  const at = (d: number) => (off === undefined ? r.inLane(d) : across(r, d, off)), path: XZ[] = [], end = Math.min(b, r.length);
  for (let d = a; d < end; d += 12) path.push(at(d));
  path.push(at(end));
  return { path, r: rad };
}

export function castOf(r: Route, spot: Spot, anim: Anim = 'idle'): { who: string; w: Want } | null {
  if (!spot.kerb || spot.id === 'sneak') return null;
  const who = `exam:${spot.id}@${place(spot.kerb)}`;
  return { who, w: { look: kit.student(rngFrom(who)), at: spot.kerb, yaw: kit.yawTo(spot.kerb, r.inLane(spot.s - 8)), anim, walkUp: true } };
}

export function carFor(r: Route, spot: Spot) {
  const f = FLEET[spot.id];
  if (!f) return null;
  const s = spot.s + (spot.lead ?? f.lead), off = spot.bay ?? 0, yaw = r.yawAt(s), at = off ? local(r.inLane(s), yaw, 0, off) : r.inLane(s);
  const w: CarWant = { kind: f.kind, at, yaw, opts: { driver: 'ai', kinematic: true, enterable: false, color: f.color } };
  return { who: `exam:${f.kind}@${place(at)}`, s, off, w };
}

export function takeCar(tw: TripWorld, r: Route, spot: Spot): { v: Vehicle; s: number; off: number } | null {
  const c = carFor(r, spot), m = c && tw.car(c.who, c.who, c.w);
  return m ? { v: m.v, s: c.s, off: c.off } : null;
}

export const nameOf = (spot: Spot) => `${spot.id}${Math.round(spot.s)}`;
export const layoutOf = (r: Route, spots: readonly Spot[]) => `${place(r.inLane(r.length))}|${spots.map(nameOf).join(',')}`;

function clearFor(tw: TripWorld, r: Route, spot: Spot) {
  const c = carFor(r, spot);
  if (c?.off) tw.clear({ parked: true }, stretch(r, c.s - 4, c.s + 10, 3, r.at(c.s).offset + c.off));
  else if (c) tw.clear({ parked: true }, { at: c.w.at, r: 6 });
  if (spot.id === 'jam') tw.clearFor(nameOf(spot), { traffic: 0 }, stretch(r, spot.s - 25, spot.s + 15, 5));
  else if (spot.id === 'chase') tw.clearFor(nameOf(spot), { traffic: 0 }, stretch(r, spot.s, spot.end + 60, 8));
  else if (spot.id === 'papers') tw.clearFor(nameOf(spot), { traffic: 0 }, stretch(r, spot.s - 5, spot.s + 47, 4, spot.side));
}

export function unseenSpot(tw: TripWorld, sites: Sites, r: Route, spot: Spot, prev?: Spot, next?: Spot): Spot {
  const c = carFor(r, spot);
  if (!c || !tw.seen(c.w.at, 3) || tw.canTake(c.who, c.w)) return spot;
  const lead = c.s - spot.s;
  for (let d = 20; d < r.length; d += 20) for (const k of [1, -1]) {
    const s = spot.s + d * k;
    if (s < 100 || s > r.length - 60 || tw.seen(r.inLane(s + lead), 6)) continue;
    const to = spotAt(sites, r, spot.id, s);
    if (to && (!prev || to.s > prev.end + 40) && (!next || to.end < next.s - 40)) return to;
  }
  return spot;
}

function freeBay(tw: TripWorld, sites: Sites, r: Route, spot: Spot): Spot {
  const c = carFor(r, spot), vs = tw.ctx.services.vehicles;
  if (!c?.off || !vs || tw.canTake(c.who, c.w)) return spot;
  const taken = (p: XZ) => vs.near(p[0], p[1], 5).some((v) => v.owner === 'vehicles');
  if (!taken(c.w.at)) return spot;
  for (const d of [8, -8, 16, 24]) {
    const bay = bayAt(sites, r, c.s + d), to = { ...spot, bay, lead: c.s + d - spot.s };
    if (bay && !taken(carFor(r, to)!.w.at)) return to;
  }
  return spot;
}

export const laidOut = (tw: TripWorld, spots: Spot[]): Spot[] => tw.set.data.spots ?? spots;

export function examWorld(ctx: Ctx, h: PackHost, r: Route, spots: readonly Spot[], ahead = false) {
  const cover: XZ[] = [];
  for (let d = 100; d < r.length + 100; d += 100) cover.push(r.inLane(Math.min(d, r.length)));
  const tw = new TripWorld(ctx, 'trips:exam', layoutOf(r, spots), r.inLane(0), cover, h.sites);
  tw.travelling = ahead;
  const start = stretch(r, -5, 40, 5);
  tw.clear({ parked: true }, start);
  tw.clearFor('start', { traffic: 0 }, start);
  const laid: Spot[] = [];
  spots.forEach((spot, i) => laid.push(ahead ? spot : unseenSpot(tw, h.sites, r, spot, laid[i - 1], spots[i + 1])));
  tw.set.data.spots = laid;
  laid.forEach((was, i) => {
    clearFor(tw, r, was);
    const spot = (laid[i] = freeBay(tw, h.sites, r, was));
    const f = castOf(r, spot), c = carFor(r, spot);
    if (f) tw.personSoon(f.who, f.who, f.w);
    if (c) tw.carSoon(c.who, c.who, c.w);
  });
  return tw;
}
