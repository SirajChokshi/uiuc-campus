import type { XZ } from '../../../core/data.ts';
import type { CabbyCar, Receipt, RiderMood, RideOffer, RideTier } from '../cabby-core/api.ts';
import { roleGender } from '../../characters/api.ts';
import { isTeam, keepCast, roleAt } from '../cabby-core/gender.ts';
import type { CabbyDeps, RiderCast, Standing, TripAsk, TripPlan } from '../cabby-core/parts.ts';
import { PREMIUM_LEVEL, PRO_LEVEL } from '../missions/career.ts';
import { calmCast, calmMood, calmOffer, knowPlaces, offerTries } from '../peaceful-cabby/index.ts';

export const DEBUT = 'debut.taxi';
const RIDERS_KEPT = 8, PLACES_KEPT = 6, WINDOW = 18, SHORTEST = 15, LONGEST = 20;

export interface Draft { offer: RideOffer; cast: RiderCast;   debut: number }

export function debutMood(debut: number, level: number): RiderMood | null {
  if (!(debut >= PREMIUM_LEVEL) || level < debut) return null;
  return debut >= PRO_LEVEL ? 'star' : 'vip';
}

const keep = <T>(list: T[], v: T, most: number) => { list.unshift(v); if (list.length > most) list.length = most; };
const positive = (v: number, or: number) => (Number.isFinite(v) && v > 0 ? v : or);

export class Offers {
  private d: CabbyDeps;
  private rng: () => number;
  private riders: string[] = [];
  private places: XZ[] = [];
  private seeded = false;
  private refused = false;
  private plain = false;
  private n = 0;
  private tag: string;

  constructor(d: CabbyDeps, rng: () => number) {
    this.d = d; this.rng = rng;
    this.tag = Math.floor(rng() * 36 ** 4).toString(36);
    if (offerTries() < 2) return;
    const make = this.make.bind(this);
    this.make = (...a) => {
      for (let i = 0; i < offerTries(); i++) {
        this.plain = i > 1;
        const got = make(...a);
        if (got && calmOffer(got.offer)) return got;
        if (!got && !this.refused) return null;
      }
      return null;
    };
  }

  seed(history: () => readonly Receipt[]) {
    if (this.seeded) return;
    this.seeded = true;
    for (const r of history()) if (r?.rider && this.riders.length < RIDERS_KEPT && !this.riders.includes(r.rider)) this.riders.push(r.rider);
  }

  make(car: CabbyCar, s: Standing, from: XZ, yaw: number | undefined, hour: number, debut: number): Draft | null {
    this.refused = false;
    const { pricing, routes, riders } = this.d, rng = this.rng;
    let { mood, tier, party } = pricing.pick(car, s, hour, rng);
    const owed = debutMood(debut, s.level);
    if (owed) {
      mood = owed; party = 1;
      const open = new Set(pricing.tiers(car, s).filter((t) => t.open).map((t) => t.tier));
      tier = (['premier', 'comfort'] as RideTier[]).find((t) => open.has(t)) ?? (tier === 'xl' ? 'standard' : tier);
    }
    mood = this.plain ? 'regular' : calmMood(mood);
    party = Math.max(1, Math.min(party || 1, car.seats > 0 ? car.seats : 3));
    const ask: TripAsk = { from, yaw, hour, rides: s.rides, long: tier === 'comfort' || tier === 'premier' || mood === 'vip' || mood === 'star', via: mood === 'errand', avoid: [...this.places], rng };
    const trip: TripPlan | null = routes.trip(ask) ?? (ask.avoid.length ? routes.trip({ ...ask, avoid: [] }) : null);
    if (!trip) return null;

    knowPlaces(trip.pickup.name, trip.dropoff.name, trip.via?.name);
    const castAsk = { mood, party, to: trip.dropoff.name, from: trip.pickup.name, hour, rng, avoid: [...this.riders],
      fromRole: trip.pickup.role || roleAt(trip.pickup.name), toRole: trip.dropoff.role || roleAt(trip.dropoff.name) };
    const house = [castAsk.fromRole, castAsk.toRole].find((k) => roleGender(k) && !isTeam(k));
    const booked = () => { const c = riders.cast(castAsk); return keepCast(c, house && !c.rider.role ? { role: house } : undefined); };
    let cast = booked();
    for (let i = 0; i < 3 && this.riders.includes(cast.rider.name); i++) cast = booked();

    cast = calmCast(cast);
    const surge = Math.max(1, positive(routes.surge(trip.pickup.at, hour), 1));
    const { viaExtra, ...q } = pricing.quote(trip, mood, tier, surge, s);
    const window = Math.min(LONGEST, Math.max(SHORTEST, positive(q.window, WINDOW))), favor = cast.lines.favor;
    const offer: RideOffer = {
      ...q, window, expires: window, id: `ride-${this.tag}-${++this.n}`, rider: cast.rider, tier,
      pickup: trip.pickup, dropoff: trip.dropoff, pickupMetres: trip.pickupMetres, tripMetres: trip.tripMetres,
      ...(trip.via && favor ? { via: { stop: trip.via, ask: favor.ask, thanks: favor.thanks, extra: viaExtra } } : {}),
    };
    if (!calmOffer(offer)) { this.refused = true; keep(this.riders, cast.rider.name, RIDERS_KEPT); keep(this.places, trip.dropoff.at, PLACES_KEPT); return null; }
    keep(this.riders, cast.rider.name, RIDERS_KEPT);
    keep(this.places, trip.pickup.at, PLACES_KEPT);
    keep(this.places, trip.dropoff.at, PLACES_KEPT);
    return { offer, cast, debut: owed ? debut : 0 };
  }
}
