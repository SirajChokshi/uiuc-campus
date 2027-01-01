import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Person } from '../../packs/encounters/stage.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import type { BikeCtx, CastOpts, Spot } from '../../play-remix/veo/api.ts';
import { stand, wearer } from '../../play-remix/veo/cast.ts';
import type { Stop } from '../../play-remix/veo/ground.ts';
import { mixFor, pair, type Offer } from '../../play-remix/veo/offer.ts';
import { PLAIN } from '../../play-remix/veo/plain.ts';
import { expected, gathering, waiter } from '../../play-remix/veo/scene.ts';
import type { Setup } from '../../play-remix/veo/shift.ts';
import { rngFrom } from '../../sites.ts';
import { questWorld, type After, type QuestSet, type SetOpts } from '../index.ts';
import { beyond, borrow, cast, castId, noticed, standing, xz } from './keep.ts';
import { castLook, castName, seedOf as personSeed } from '../persona.ts';
import type { CharactersService } from '../../../characters/api.ts';

export const homeSet = (s: Stop): SetOpts => ({ key: 'veo:shift', area: { at: s.at, r: 15 }, layout: '1', indoor: false });
export const shiftSet = (S: Setup): SetOpts => ({ key: 'veo:shift:ways', area: beyond(S.board.home.at, [S.board.home.at, ...S.board.safe.map((i) => S.board.demands[i].stop.at)]), layout: '1', indoor: false });
export const takeHome = (ctx: Ctx, S: Setup) => questWorld(ctx).take(homeSet(S.c.home));
export const takeShift = (ctx: Ctx, S: Setup) => questWorld(ctx).take(shiftSet(S));

export const seedOf = (S: Setup, o: Offer) => rngFrom(`${S.seed}:${o.kind.id}:${Math.round(o.spot.at[0])}`);
export const hostId = (o: Offer, name: string) => `${o.kind.id}:${name}@${Math.round(o.spot.at[0])},${Math.round(o.spot.at[1])}`;

export function later(S: Setup, at: number, used: Set<string>): Offer[] {
  const { c, board, n, seed, kinds, forced } = S, k = board.safe.indexOf(at);
  const leg = k === 0 ? 1 : 2, from = k <= 0 ? board.home : board.demands[board.safe[k - 1]].stop, to = board.demands[at].stop;
  const hubs = board.safe.filter((i, j) => i !== at && (j > k || leg === 1 || k === 2)).slice(0, 3 - leg);
  return pair({ c, from: to, leg, groups: mixFor(n, leg), kinds, plain: PLAIN, used, toward: hubs.map((i) => board.demands[i].stop.at), hubs, rng: rngFrom(`${seed}:${at}`), forced, incoming: c.between(from, to) ?? undefined });
}

export function deal(S: Setup) {
  const used = new Set(S.first.map((o) => o.kind.id)), out = new Map<number, Offer[]>();
  for (const i of S.board.safe) out.set(i, later(S, i, used));
  return out;
}

export function bikesFor(ctx: Ctx, rides: Rides, set: QuestSet, S: Setup, from: Stop, offers: Offer[], ahead = false): Vehicle[] {
  const memo = (set.data.memo ??= new Map<string, { v: Vehicle; at: XZ }>()) as Map<string, { v: Vehicle; at: XZ }>;
  const id = (o: Offer) => `${S.seed}:${o.kind.id}:${Math.round(o.spot.at[0])}`;
  const out: Vehicle[] = [];
  const order = offers.map((_, i) => i).sort((a, b) => Number(memo.has(id(offers[b]))) - Number(memo.has(id(offers[a]))));
  for (const i of order) {
    const o = offers[i], m = memo.get(id(o));
    out[i] = bikeFor(ctx, rides, set, S, from, o, offers, ahead, m);
    memo.set(id(o), { v: out[i], at: xz(out[i]) });
  }
  return out;
}

function bikeFor(ctx: Ctx, rides: Rides, set: QuestSet, S: Setup, from: Stop, o: Offer, others: Offer[], ahead: boolean, m?: { v: Vehicle; at: XZ }): Vehicle {
  const vs = ctx.services.vehicles, { at, yaw } = o.spot;
  if (m && dist(xz(m.v), m.at) < 4.5 && standing(ctx, m.at, 4.5).includes(m.v)) return borrow(ctx, rides, set, m.at, m.v.yaw, { same: m.v, lock: true, ahead });
  const fits = (p: XZ) => dist(p, at) < 4.5 || (dist(p, from.at) > 6 && dist(p, from.at) < 60 && others.every((q) => q === o || dist(q.spot.at, p) > 10) && S.c.walkable(from.at, p));
  return borrow(ctx, rides, set, at, yaw, {
    reach: o.kind.stuck ? 8 : 45, fits, lock: true, ahead,
    place: () => {
      const free = vs.findSpawnSpot?.('bike', at[0], at[1], { yaw, radius: 4, where: 'any' });
      if (free) return { at: [free.x, free.z], yaw };
      return vs.findSpawnSpot || vs.near(at[0], at[1], 1.5).length ? rides.stand(at, yaw) : { at, yaw };
    },
  });
}

export function hostsOf(h: PackHost, S: Setup, o: Offer, v: Vehicle) {
  const out: { name: string; at: XZ; o: CastOpts }[] = [];
  if (!o.kind.stuck) return out;
  const rng = seedOf(S, o), none = () => {};
  const b = {
    s: h, ground: S.c, kind: o.kind, spot: o.spot, bike: v, rng, at: xz(v), phase: 'wait', riding: false, ride: null, t: 0,
    prompt: () => none, on: none, own: none, say: none, flash: none, sound: none, key: () => 'E',
    person: (name: string, at: XZ, c: CastOpts = {}) => { out.push({ name, at, o: { role: 'client', ...c } }); return { pos: at, name } as unknown as Person; },
    around: (p: XZ, min: number, max: number) => h.sites.nearby(p, min, max, rng() * Math.PI * 2),
    busy: () => false, strain: () => 0,
  } as unknown as BikeCtx;
  try { o.kind.start(b); } catch (e) { console.warn('[activities] veo host', e); return []; }
  return out;
}

export function veoLook(C: CharactersService | undefined, id: string, name: string, o: CastOpts, place?: string) {
  const look = wearer(name, { ...o, look: { seed: personSeed(id), ...o.look } });
  return castLook(look, { name, role: look.role, places: [place], keepsName: true }, C);
}

function put(h: PackHost, set: QuestSet, id: string, name: string, at: XZ, o: CastOpts, after: After, place?: string) {
  const key = castId(h.ctx, set, id, at), look = veoLook(h.ctx.services.characters, id, name, o, place);
  if (set.get(key) || !noticed(h, at)) cast(h.ctx, h.sites, set, key, at, () => stand({ ctx: h.ctx, here: h.here }, set, castName(name, look), at, { ...o, look }), { after, look });
}

export function stageHome(h: PackHost, rides: Rides, S: Setup, set: QuestSet, after: After) {
  const bikes = bikesFor(h.ctx, rides, set, S, S.c.home, S.first, true);
  S.first.forEach((o, i) => { for (const q of hostsOf(h, S, o, bikes[i])) put(h, set, hostId(o, q.name), q.name, q.at, { ...q.o, face: xz(bikes[i]) }, after, o.spot.where); });
}

export function stageHub(h: PackHost, rides: Rides, S: Setup, set: QuestSet, i: number, offers: Offer[]) {
  const d = S.board.demands[i];
  const bikes = bikesFor(h.ctx, rides, set, S, d.stop, offers, true);
  offers.forEach((o, k) => { for (const q of hostsOf(h, S, o, bikes[k])) put(h, set, hostId(o, q.name), q.name, q.at, { ...q.o, face: xz(bikes[k]) }, 'leave', o.spot.where); });
  const { spots } = gathering(S.c, d), n = expected(d, 0, dist(S.c.home.at, d.stop.at), spots.length);
  for (let k = 0; k < n; k++) { const w = waiter(d, k); put(h, set, w.id, w.name, spots[k], { ...w.o, face: d.stop.at }, 'leave', d.stop.name); }
}

export const spotAt = (o: Spot, v: Vehicle): Spot => (dist(o.at, xz(v)) < 4.5 ? o : { at: xz(v), yaw: v.yaw, where: o.where ? 'nearby' : undefined, tag: o.tag });
