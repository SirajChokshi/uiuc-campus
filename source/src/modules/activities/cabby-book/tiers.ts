import { TIER_NAMES } from '../cabby-core/parts.ts';
import { fareFor, FLAG_FALL, partFare } from './fare.ts';
import type { BookingTier } from '../cabby-core/api.ts';

interface Tier { name: string; rate: number; blurb: string;   wait: number }

export const TIERS: Record<BookingTier, Tier> = {
  standard: { name: TIER_NAMES.standard, rate: 1, blurb: 'Everyday rides', wait: 20 },
  comfort: { name: TIER_NAMES.comfort, rate: 1.4, blurb: 'Nicer cars, top-rated drivers', wait: 25 },
};
export const TIER_IDS = Object.keys(TIERS) as BookingTier[];

export const tierOf = (t: unknown, usual: BookingTier = 'standard'): BookingTier => (t === 'standard' || t === 'comfort' ? t : usual);
export const fare = (metres: number, t: BookingTier) => fareFor(metres, TIERS[t].rate);
export const earlyFare = (driven: number, quoted: number, t: BookingTier) => partFare(driven, quoted, TIERS[t].rate);
export const sunkFare = (driven: number, t: BookingTier) => Math.max(0, fare(driven, t) - Math.round(FLAG_FALL * TIERS[t].rate));
