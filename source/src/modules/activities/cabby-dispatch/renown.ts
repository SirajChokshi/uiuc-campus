import type { Medal } from '../api.ts';
import type { RideOffer } from '../cabby-core/api.ts';
import type { Verdict } from '../cabby-core/parts.ts';
import { dist } from '../graph.ts';
import { medalFor, pointsFor, type Outcome } from '../missions/career.ts';

export const RIDES_PER_SHIFT = 3;
const SHIFT_METRES = 1900;
const SHIFT_PAY: Record<Medal, number> = { gold: 380, silver: 340, bronze: 310 };
const PACE = 11, STOPS = 10;
const SHIFT_SECONDS = SHIFT_METRES / PACE + STOPS * RIDES_PER_SHIFT;
const LEAST = 0.15, MOST = 1;

const m = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

export function shiftShare(o: Pick<RideOffer, 'pickupMetres' | 'tripMetres' | 'pickup' | 'dropoff' | 'via'>, viaDone = false) {
  let metres = m(o.pickupMetres) + m(o.tripMetres);
  if (viaDone && o.via) metres += Math.min(400, Math.max(0, (dist(o.pickup.at, o.via.stop.at) + dist(o.via.stop.at, o.dropoff.at) - dist(o.pickup.at, o.dropoff.at)) * 1.3));
  return Math.min(MOST, Math.max(LEAST, (metres / PACE + STOPS) / SHIFT_SECONDS));
}

export interface Past {   rides: number;   fresh: boolean;   known: number }

export function rideRep(share: number, medal: Medal | undefined, past: Past): number {
  const shift: Outcome & { known: number; repeats: number; seconds: number } = {
    kind: 'taxi', slot: 'taxi', pay: SHIFT_PAY[medal ?? 'silver'], first: past.rides === 0, newKind: false, medal,
    known: past.known, repeats: Math.floor(past.rides / RIDES_PER_SHIFT), seconds: SHIFT_SECONDS,
  };
  const whole = pointsFor(shift);
  const novelty = past.fresh ? pointsFor({ ...shift, newKind: true }) - whole : 0;
  return Math.max(1, Math.round(whole * share)) + novelty;
}

export function medalOf(v: Verdict, s?: { award?: Medal | null }): Medal | undefined {
  if (s?.award !== undefined) return s.award ?? undefined;
  const q = Number.isFinite(v.score) ? v.score : m(v.quality);
  return medalFor(Math.min(1, Math.max(0, q)));
}

export const loreDue = (n: number) => n % RIDES_PER_SHIFT === 0;
