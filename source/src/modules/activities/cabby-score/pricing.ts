import type { XZ } from '../../../core/data.ts';
import type { CabbyCar, DriverProfile, RiderMood, RideTier } from '../cabby-core/api.ts';
import { TIER_NAMES, type Pricing, type Standing, type TripPlan } from '../cabby-core/parts.ts';
import { dist } from '../graph.ts';
import { tipShare } from '../missions/career.ts';
import { calmMood, calmMoods } from '../peaceful-cabby/index.ts';
import { kit } from '../plan.ts';
import { clamp, MOOD_LIST, MOODS, moodOf, num, TIER_LIST, tierOf, TIERS } from './moods.ts';

const COMFORT_RATING = 4.7, COMFORT_RIDES = 5, PREMIER_RATING = 4.6;
const MOST_SURGE = 2;

export const pickupTime = (metres: number) => Math.max(3, Math.round(metres / kit.PACE.drive + 4));
export const tripTime = (metres: number) => Math.max(8, Math.round(metres / kit.PACE.drive + 6));

const metres = (m: number) => clamp(num(m), 0, 8000);

export function detourOf(from: XZ, via: XZ, to: XZ) {
  return clamp(num((dist(from, via) + dist(via, to) - dist(from, to)) * 1.3), 60, 400);
}


const rated = (s: Standing, at: number) => num(s.rating) >= at - 1e-9;

function lock(tier: RideTier, car: CabbyCar | null, s: Standing): string {
  if (!car) return 'Choose a car';
  const has = car.tiers?.includes(tier) ?? false;
  switch (tier) {
    case 'standard': return '';
    case 'comfort': {
      if (has) return '';
      const left = COMFORT_RIDES - num(s.rides), good = rated(s, COMFORT_RATING);
      if (left <= 0) return good ? '' : `Reach a ${COMFORT_RATING} rating`;
      if (good && left < COMFORT_RIDES) return `${left} more ride${left === 1 ? '' : 's'} at ${COMFORT_RATING}+`;
      return `Nicer car or ${COMFORT_RATING} rating`;
    }
    case 'xl': return has && num(car.seats, 3) >= 2 ? '' : 'Needs a roomier car';
    case 'premier':
      if (!has) return rated(s, PREMIER_RATING) ? 'Needs a top-end car' : `Top-end car and ${PREMIER_RATING} rating`;
      return rated(s, PREMIER_RATING) ? '' : `Reach a ${PREMIER_RATING} rating`;
    default: { const never: never = tier; return never; }
  }
}

export const tiers = (car: CabbyCar | null, s: Standing): DriverProfile['tiers'] => TIER_LIST.map((tier) => {
  const needs = lock(tier, car, s);
  return needs ? { tier, name: TIER_NAMES[tier], open: false, needs } : { tier, name: TIER_NAMES[tier], open: true };
});

const STANDINGS: [name: string, rides: number, rating: number][] = [
  ['Cabby Platinum', 60, 4.8], ['Cabby Gold', 30, 4.6], ['Cabby Silver', 15, 4.4], ['Cabby Blue', 5, 0],
];
export const status = (rating: number, rides: number) =>
  STANDINGS.find(([, n, r]) => num(rides) >= n && num(rating) >= r - 1e-9)?.[0] ?? 'New driver';


export const INTRO: readonly RiderMood[] = ['regular', 'hurry', 'gentle', 'regular', 'errand', 'thrill'];

const isNight = (hour: number) => { const h = ((num(hour, 12) % 24) + 24) % 24; return h >= 21 || h < 5; };

function draw<T>(items: readonly T[], weight: (t: T) => number, rng: () => number): T {
  const total = items.reduce((a, t) => a + Math.max(0, weight(t)), 0);
  let r = clamp(num(rng()), 0, 0.999999) * total;
  for (const t of items) { r -= Math.max(0, weight(t)); if (r < 0) return t; }
  return items[items.length - 1];
}

export function pick(car: CabbyCar, s: Standing, hour: number, rng: () => number) {
  const rides = Math.max(0, Math.floor(num(s.rides))), level = num(s.level, 1), night = isNight(hour);
  const open = TIER_LIST.filter((t) => !lock(t, car, s));
  const tier: RideTier = rides === 0 || !open.length ? 'standard' : draw(open, (t) => TIERS[t].share * (t === 'xl' && night ? 1.4 : 1), rng);
  let mood: RiderMood;
  if (rides < INTRO.length) mood = INTRO[rides];
  else {
    const pool = calmMoods(MOOD_LIST.filter((m) => level >= (MOODS[m].level ?? 0)));
    mood = draw(pool, (m) => (night ? MOODS[m].night : MOODS[m].day) * (TIERS[tier].lean[m] ?? 1), rng);
  }
  const seats = clamp(Math.floor(num(car?.seats, 3)), 1, 3);
  let party = 1;
  if (tier === 'xl') party = Math.min(seats, rng() < 0.5 ? 2 : 3);
  else if (rides >= 3 && seats >= 2 && mood !== 'vip' && mood !== 'star' && rng() < (night ? 0.25 : 0.12)) party = 2;
  return { mood: calmMood(mood), tier, party };
}


const SHIFT_SHARE = 13, WORTH = 1.12;
const FARE_SHARE = 0.62, TIP_SHARE = 0.31;
const GENEROSITY = 0.6;
const MOST_PREMIUM = 1.9;
const TIPPED_APPROACH = 250;

const worthOf = (pickup: number, trip: number) => kit.wage((pickup + trip) / kit.PACE.drive + 10);

export function quote(trip: TripPlan, mood: RiderMood, tier: RideTier, surge: number, s: Standing) {
  const m = moodOf(calmMood(mood)), t = tierOf(tier), up = metres(trip.pickupMetres), down = metres(trip.tripMetres);
  const busy = Math.round(clamp(num(surge, 1), 1, MOST_SURGE) * 100) / 100;
  const worth = (worthOf(up, down) + SHIFT_SHARE) * WORTH * busy;
  const fare = Math.max(8, Math.round(worth * FARE_SHARE * Math.min(MOST_PREMIUM, t.fare * m.fare)));
  const tipped = up > TIPPED_APPROACH ? (worthOf(TIPPED_APPROACH + (up - TIPPED_APPROACH) / 2, down) + SHIFT_SHARE) * WORTH * busy : worth;
  const generous = 1 + (m.tips - 1) * GENEROSITY;
  const tip = Math.max(5, Math.round(tipped * TIP_SHARE * Math.min(MOST_PREMIUM, t.tips * m.fare) * generous * tipShare((g) => !!s.owns?.(g))));
  const more = trip.via ? detourOf(trip.pickup.at, trip.via.at, trip.dropoff.at) : 120;
  const viaExtra = Math.max(8, Math.round(Math.max(tip * 0.45, (more / kit.PACE.drive + 6) * 1.2) * t.fare));
  const rides = num(s.rides);
  const window = rides < 3 ? 25 : mood === 'hurry' ? 12 : 15;
  return { fare, surge: busy, tipUpTo: tip, pickupSeconds: pickupTime(up), tripSeconds: tripTime(down), window, viaExtra };
}

export const pricing: Pricing = { pick, quote, tiers, status };
