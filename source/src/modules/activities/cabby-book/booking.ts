import type { XZ } from '../../../core/data.ts';
import { isLotCode, isXZ } from '../../hud/util.ts';
import type { ChauffeurPlan } from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { Signal } from '../cabby-core/store.ts';
import { dist } from '../graph.ts';
import { ask, Plans, WAIT } from './chauffeur.ts';
import { choices, rideSeconds, SHORTEST } from './fare.ts';
import type { PackHost } from '../packs.ts';
import type { BookingDriver, BookingPhase, BookingPlace, BookingQuote, BookingState, BookingTier, CabbyBooking } from '../cabby-core/api.ts';
import { PlaceIndex, recent, remember } from './places.ts';
import { Routes } from './routes.ts';
import { calmRefusal, calmTrip, calmWaypoint, knowPlaces } from '../peaceful-cabby/index.ts';
import { earlyFare, fare, sunkFare, tierOf, TIERS } from './tiers.ts';

export const NO_STREET = 'No street near here. Walk closer to one.';
export const UNREACHABLE = 'Your driver can’t get there';
const BUSY = 'You already have a Cabby booked';
const STANDS = 60, DRIFT = 250;
const OFFERED = 36, LEADING = 10;
const KIND = 'kind:';

export interface Trip {
  to: BookingPlace; goal: XZ; tier: BookingTier; fare: number; length: number; wait: number;
  seconds?: number; plan?: ChauffeurPlan;
}
export const secondsOf = (t: Trip) => t.seconds ?? rideSeconds(t.length);
export const replanned = (t: Trip, plan: ChauffeurPlan): Trip => ({ ...t, plan, length: plan.metres, seconds: plan.seconds });

export interface Underway {
  phase: Exclude<BookingPhase, 'idle'> | 'leaving';
  driver: BookingDriver; tier: BookingTier; pickup: XZ; trip: Trip | null; driven: number;
  at: XZ; left: number;
  pace: number;
  v?: Vehicle; eta?: number; path?: readonly XZ[];
  skipping: boolean;
}

export interface Rides {
  readonly now: Underway | null;
  refusal(): string;
  kerb(p: XZ): XZ | null;
  waypoint(): { at: XZ; name: string } | null;
  call(t: Trip): boolean;
  go(t: Trip): boolean;
  refuse(why: string): boolean;
  cancel(): void;
  pullOver(): void;
  skip(): unknown;
  charge(n: number, what: string): number;
  ready?(t: BookingTier): void;
}

const copy = (p: XZ): XZ => [p[0], p[1]];
const aboard = (u: Underway | null) => !!u && !u.skipping && (u.phase === 'riding' || u.phase === 'choosing');

function clean(p: BookingPlace | null | undefined): BookingPlace | null {
  if (!p || !isXZ(p.at)) return null;
  const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Dropped pin';
  return { id: typeof p.id === 'string' && p.id ? p.id : `pin:${Math.round(p.at[0])},${Math.round(p.at[1])}`, name, at: copy(p.at), ...(p.note ? { note: p.note } : {}) };
}

export class Booking implements CabbyBooking {
  readonly api: CabbyBooking = {
    state: () => this.state(), subscribe: (fn) => this.subscribe(fn), places: (q) => this.places(q),
    quote: (p, t) => this.quote(p, t), book: (p, t) => this.book(p, t),
    cancel: () => this.cancel(), stopHere: () => this.stopHere(), skip: () => this.skip(), rate: (s, t) => this.rate(s, t), path: (p) => this.path(p),
    opener: undefined,
  };
  private offered = new Map<string, { trip: Trip; from: XZ; at: number; aboard: boolean }>();
  private owed: (() => void)[] = [];
  private plans = new Plans();
  readonly routes: Routes;
  readonly route?: (a: XZ, b: XZ) => XZ[];
  private mix?: { at: XZ; list: BookingPlace[] };
  private h: PackHost;
  private rides: Rides;
  private say: () => string;
  private index: PlaceIndex;
  private heard = new Signal<void>();
  private street?: { at: XZ; kerb: XZ | null };
  private shown?: { of: Trip; quote: BookingQuote };
  private last: BookingState['last'] = null;

  constructor(h: PackHost, rides: Rides, say: () => string) {
    this.h = h; this.rides = rides; this.say = say;
    const W = h.ctx.services.world;
    if (W?.route) this.route = (a, b) => W.route(a, b, 'drive') ?? [];
    this.routes = new Routes(h.sites, this.route);
    this.index = new PlaceIndex(h.ctx.data ?? h.sites.data, () => h.sites.landmarks ?? []);
  }

  private get S() { return this.h.ctx.services; }
  private get cash() { return this.h.ctx.state.money; }

  kerb() {
    const p = this.h.here;
    if (!this.street || dist(this.street.at, p) > 6) this.street = { at: copy(p), kerb: this.rides.kerb(p) };
    return this.street.kerb;
  }

  refusal() {
    const u = this.rides.now;
    if (u) return aboard(u) ? '' : u.phase === 'stopping' || u.phase === 'leaving' || u.skipping ? 'Your ride is ending' : u.phase === 'boarding' ? 'You’re getting in' : BUSY;
    return calmRefusal(this.rides.refusal()) || (this.kerb() ? '' : NO_STREET);
  }

  state(): BookingState {
    const u = this.rides.now, refusal = calmRefusal(this.refusal()), summary = this.say();
    if (!u) return { phase: 'idle', refusal, driver: null, quote: null, pickup: null, car: null, metresLeft: 0, secondsLeft: 0, stopFare: 0, summary, last: this.last };
    const moving = u.phase === 'coming' || u.phase === 'riding';
    return {
      phase: u.phase === 'leaving' ? 'stopping' : u.phase, refusal, driver: u.driver, quote: u.trip && this.quoteOf(u.trip),
      pickup: u.pickup, car: u.at, metresLeft: moving ? Math.round(u.left) : 0, secondsLeft: moving ? Math.ceil(u.eta ?? rideSeconds(u.left) * u.pace) : 0,
      stopFare: u.phase === 'riding' && u.trip ? earlyFare(u.driven, u.trip.fare, u.trip.tier) : 0, summary, last: this.last,
    };
  }

  subscribe(fn: () => void) { return this.heard.on(() => fn()); }
  changed() { this.heard.emit(); }

  ended(t: Trip, paid: number, driver: BookingDriver, arrived: boolean, street?: string) {
    this.last = { place: arrived ? t.to.name : street || t.to.name, fare: paid, driver };
    if (arrived) remember(this.h.ctx.state.flags, t.to);
  }


  private mine(): BookingPlace[] {
    const out: BookingPlace[] = [], w = this.rides.waypoint();
    if (w) out.push({ id: 'waypoint', name: calmWaypoint(w.name || 'Your waypoint'), at: copy(w.at), note: 'Waypoint' });
    for (const m of this.S.homes?.homes ?? []) out.push({ id: `home:${m.id}`, name: m.name.split(',')[0], at: copy(m.spawn.at), note: 'Home' });
    const next = this.S.activities?.suggestion;
    if (next && !next.dynamic) out.push({ id: `next:${next.id}`, name: next.name, at: copy(next.at), note: 'Up next' });
    return [...out, ...recent(this.h.ctx.state.flags).slice(0, 3)];
  }

  private get from() { return this.rides.now?.at ?? this.kerb() ?? this.h.here; }

  places(query?: string): BookingPlace[] {
    return this.list(query).filter((p) => calmTrip(this.h.ctx, p));
  }

  private list(query?: string): BookingPlace[] {
    const from = this.from;
    if (typeof query === 'string' && query.startsWith(KIND)) {
      const to = this.rides.now?.trip?.to;
      return (this.index.shelved(query.slice(KIND.length), from) ?? []).filter((p) => (!to || (p.id !== to.id && dist(p.at, to.at) > 60)) && this.routes.goal(p.at));
    }
    const mine = this.mine();
    if (typeof query === 'string' && query.trim()) return this.index.find(query, from, mine);
    const sights = (this.h.sites.landmarks ?? []).map((l, i): BookingPlace => ({ id: l.id ?? `sight:${i}`, name: l.name, at: copy(l.at) })).filter((p) => !isLotCode(p.name));
    if (!this.mix || dist(this.mix.at, from) > 300) this.mix = { at: copy(from), list: this.index.mixed(from) };
    const to = this.rides.now?.trip?.to, fresh = (p: BookingPlace) => !to || (p.id !== to.id && dist(p.at, to.at) > 60);
    const pin = mine.filter((p) => p.note === 'Waypoint'), own = choices(from, mine.filter((p) => p.note !== 'Waypoint' && fresh(p) && !pin.some((w) => w.name === p.name)), OFFERED, 0);
    const lead = choices(from, [...pin, ...own, ...sights.filter(fresh)], pin.length + own.length + LEADING).filter((p) => !p.note);
    const out = [...pin, ...own, ...lead], names = new Set(out.map((p) => p.name));
    for (const p of [...this.mix.list, ...sights]) {
      if (out.length >= OFFERED) break;
      if (names.has(p.name) || !fresh(p) || dist(from, p.at) < SHORTEST || !this.routes.goal(p.at)) continue;
      names.add(p.name); out.push({ ...p, at: copy(p.at) });
    }
    return out;
  }


  plan(place: BookingPlace, tier?: BookingTier): Trip | null {
    const to = this.given(place), u = this.rides.now;
    if (!to || !calmTrip(this.h.ctx, to)) return null;
    const from = u ? u.at : this.kerb();
    if (!from || dist(from, to.at) < SHORTEST) return null;
    const goal = this.routes.goal(to.at);
    if (!goal) return null;
    const t = u ? u.tier : tierOf(tier), C = this.S.traffic?.chauffeur;
    const cost = (length: number) => fare(length, t) + (u?.trip ? sunkFare(u.driven, t) : 0), wait = u ? 0 : TIERS[t].wait;
    if (C) {
      const plan = this.plans.get(C, from, ask(goal, to.at), this.clock, u?.v);
      return plan && { to, goal, tier: t, length: plan.metres, seconds: plan.seconds, plan, fare: cost(plan.metres), wait: wait && WAIT };
    }
    const length = this.routes.length(from, goal, u ? 60 : 15);
    return { to, goal, tier: t, length, fare: cost(length), wait };
  }

  path(place?: BookingPlace): XZ[] {
    if (!this.S.traffic?.chauffeur) return [];
    const to = place && this.given(place);
    const p = place ? to && (this.standing(to)?.plan ?? this.plan(to)?.plan)?.path : this.rides.now?.path;
    return p ? p.map(copy) : [];
  }

  private given(place: BookingPlace) {
    const to = clean(place);
    if (to) { to.at = this.routes.inside(to.at); knowPlaces(to.name); }
    return to;
  }

  private quoteOf(t: Trip): BookingQuote {
    if (this.shown?.of !== t) this.shown = { of: t, quote: this.priced(t) };
    this.shown.quote.affordable = t.fare <= this.cash;
    return this.shown.quote;
  }

  private priced(t: Trip): BookingQuote {
    return { place: t.to, tier: t.tier, fare: t.fare, metres: Math.round(t.length), seconds: Math.round(secondsOf(t)), pickupSeconds: Math.round(t.wait), affordable: t.fare <= this.cash };
  }

  private key(t: { to: BookingPlace; tier: BookingTier }) { return `${t.tier}|${t.to.id}|${Math.round(t.to.at[0])},${Math.round(t.to.at[1])}`; }
  private get clock() { return this.h.ctx.time ?? 0; }

  quote(place: BookingPlace, tier?: BookingTier) {
    const t = this.plan(place, tier);
    if (!t) return null;
    if (!this.rides.now) this.rides.ready?.(t.tier);
    if (this.offered.size > 200) this.offered.clear();
    this.offered.set(this.key(t), { trip: t, from: copy(this.from), at: this.clock, aboard: !!this.rides.now });
    return this.priced(t);
  }

  private standing(to: BookingPlace, tier?: BookingTier) {
    const u = this.rides.now, o = this.offered.get(this.key({ to, tier: u ? u.tier : tierOf(tier) }));
    return o && o.aboard === !!u && this.clock - o.at < STANDS && dist(o.from, this.from) < DRIFT ? { ...o.trip, to } : null;
  }

  book(place: BookingPlace, tier?: BookingTier) {
    const why = this.refusal();
    if (why) return this.rides.refuse(why);
    const to = this.given(place);
    const t = to && calmTrip(this.h.ctx, to) && (this.standing(to, tier) ?? this.plan(to, tier));
    if (!t) return this.rides.refuse(to && dist(this.from, to.at) < SHORTEST ? 'That’s close enough to walk' : UNREACHABLE);
    if (t.fare > this.cash) return this.rides.refuse('Not enough money for that ride');
    const fresh = !this.rides.now, ok = fresh ? this.rides.call(t) : this.rides.go(t);
    if (ok) { this.offered.clear(); this.plans.clear(); if (fresh) this.last = null; }
    return ok;
  }

  private soon(fn: () => void) { if (this.h.ctx.state.paused) this.owed.push(fn); else fn(); }
  resume() { if (this.owed.length) for (const fn of this.owed.splice(0)) fn(); }

  cancel() { this.soon(() => this.rides.cancel()); }
  stopHere() { this.soon(() => this.rides.pullOver()); }
  skip() { this.soon(() => void this.rides.skip()); }

  rate(_stars: number, tip: number) {
    const l = this.last;
    if (!l) return;
    this.last = null;
    if (Number.isFinite(tip) && tip > 0) this.rides.charge(Math.round(tip), `Tip for ${l.driver.name}`);
    this.changed();
  }

  opened() {
    const app = this.S.activities?.cabby?.opener, open = this.api.opener ?? (app && (() => app('ride')));
    if (typeof open !== 'function') return false;
    try { open(); } catch (e) { console.warn('[cabby] opener', e); return false; }
    return this.S.phone ? this.S.phone.isOpen : true;
  }
}
