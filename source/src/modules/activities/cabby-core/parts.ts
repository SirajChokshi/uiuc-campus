import type { XZ } from '../../../core/data.ts';
import type { Appearance, Gender, GenderVoice, Pronouns } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { ActivityInfo } from '../api.ts';
import type { PackHost, Session } from '../packs.ts';
import type { Plan } from '../plan.ts';
import type { Sites } from '../sites.ts';
import type { CabbyCar, DriverProfile, Earnings, Gig, GigCategory, GigRecord, GigStats, Hotspot, LiveRide, Receipt, Rider, RiderMood, RideOffer, RideStop, RideTier } from './api.ts';

export const CABBY_COLOR = '#a8e63a';
export const GIGS_COLOR = '#ff7a1a';
export const TIER_NAMES: Record<RideTier, string> = { standard: 'Cabby', comfort: 'Cabby Comfort', xl: 'Cabby XL', premier: 'Cabby Premier' };

export const noEarnings = (): Earnings => ({ total: 0, fares: 0, tips: 0, bonus: 0, rides: 0, metres: 0, seconds: 0 });
export function addEarnings(e: Earnings, r: Receipt): Earnings {
  e.total += r.total; e.fares += r.fare; e.tips += r.tip; e.bonus += r.bonus; e.rides++; e.metres += r.metres; e.seconds += r.seconds;
  return e;
}

export interface CarDesk {
  list(): CabbyCar[];
  chosen(): CabbyCar | null;
  choose(id: number): boolean;
  vehicle(): Vehicle | null;
  bring(): boolean;
  guide(): void;
  findDealer(): boolean;
}

export interface TripAsk {
  from: XZ;
  yaw?: number;
  hour: number;
  rides: number;
  long?: boolean;
  via?: boolean;
  avoid: readonly XZ[];
  rng: () => number;
}
export interface TripPlan { pickup: RideStop; dropoff: RideStop; via?: RideStop; pickupMetres: number; tripMetres: number }
export interface Routes {
  trip(ask: TripAsk): TripPlan | null;
  metres(a: XZ, b: XZ): number;
  path(a: XZ, b: XZ): XZ[];
  hotspots(hour: number): Hotspot[];
  surge(at: XZ, hour: number): number;
  warm?(budgetMs: number): boolean;
}
export type MakeRoutes = (sites: Sites) => Routes;

export interface RiderLines {
  text: string[];
  hail: string;
  hello: string;
  chat: string[];
  ouch: string[]; late: string[]; slow: string[]; idle: string[]; lost: string[]; horn: string[]; stunt: string[]; near: string[];
  bye: [string, string, string];
  review: [string, string, string];
  favor?: { ask: string; thanks: string };
}
export interface RiderAsk {
  mood: RiderMood; party: number; to: string; from: string; hour: number; rng: () => number; avoid?: readonly string[];
  fromRole?: string; toRole?: string;
  gender?: Gender;
  role?: string;
}
export interface RiderCast {
  rider: Rider; lines: RiderLines; looks: Appearance[];
  voice?: GenderVoice; pronouns?: Pronouns;
}
export interface RiderBook { cast(ask: RiderAsk): RiderCast }

export interface Standing {
  level: number;
  payBonus: number;
  rating: number;
  rides: number;
  streak: number;
  owns(gear: string): boolean;
  tipsPerk: boolean;
}
export interface Pricing {
  pick(car: CabbyCar, s: Standing, hour: number, rng: () => number): { mood: RiderMood; tier: RideTier; party: number };
  quote(trip: TripPlan, mood: RiderMood, tier: RideTier, surge: number, s: Standing): Pick<RideOffer, 'fare' | 'surge' | 'tipUpTo' | 'pickupSeconds' | 'tripSeconds' | 'window'> & { viaExtra: number };
  tiers(car: CabbyCar | null, s: Standing): DriverProfile['tiers'];
  status(rating: number, rides: number): string;
}
export interface DriveSample { dt: number; speed: number; accel: number; lateral: number; drift: number; airborne: boolean; metresLeft: number }
export type JudgeCue = 'ouch' | 'late' | 'slow' | 'idle' | 'lost' | 'horn' | 'stunt' | 'near' | 'chat' | 'favor';
export interface Verdict { quality: number; stars: number; fare: number; tip: number; bonus: number; total: number; badges: string[]; score: number }
export interface Judge {
  readonly quality: number;
  readonly stars: number;
  readonly gauges: LiveRide['gauges'];
  readonly limit?: number;
  approach(dt: number): void;
  drive(s: DriveSample): void;
  crash(force: number): void;
  horn(): void;
  favored(): void;
  cue(): JudgeCue | null;
  verdict(): Verdict;
}
export type MakeJudge = (offer: RideOffer, s: Standing) => Judge;

export interface Store { num(k: string): number; set(k: string, v: number | string | undefined): void; get(k: string): unknown }
export interface Ledger {
  profile(tiers: DriverProfile['tiers'], status: (rating: number, rides: number) => string): DriverProfile;
  standing(level: number, payBonus: number, tipsPerk: boolean): Standing;
  offered(accepted: boolean): void;
  record(r: Receipt): void;
  cancelled(): void;
  readonly car: number;
  setCar(id: number): void;
}

 
export interface Passengers {
  readonly position: XZ;
  readonly aboard: boolean;
  greet(car: Vehicle): void;
  board(car: Vehicle): void;
  leave(to: XZ): void;
  say(text: string): void;
  tick(dt: number): boolean;
  dismiss(): void;
}
export type MakePassengers = (host: PackHost, cast: RiderCast, at: XZ, yaw: number) => Passengers;

export interface RideHooks {
  offer: RideOffer;
  cast: RiderCast;
  car: Vehicle;
  judge: Judge;
  routes: Routes;
  passengers: MakePassengers;
  phase(p: 'toPickup' | 'boarding' | 'riding' | 'dropoff'): void;
  said(text: string): void;
  live: LiveRide;
  done(v: Verdict, s: Session): void;
  ended(success: boolean, why?: string): void;
}
export type PlanRide = (hooks: RideHooks) => Plan;

export interface CabbyDeps {
  cars: CarDesk;
  routes: Routes;
  riders: RiderBook;
  pricing: Pricing;
  judge: MakeJudge;
  ledger: Ledger;
  passengers: MakePassengers;
  planRide: PlanRide;
}

export interface GigFacts {
  here: XZ;
  hour: number;
  level: number;
  payBonus: number;
  driving?: string;
  busy: boolean;
}
export interface GigBook {
  stats(): GigStats;
  record(r: GigRecord): void;
  saved(): string[];
  toggle(id: string): boolean;
}
export type Classify = (a: ActivityInfo) => { category: GigCategory; label: string } | null;
export type DescribeGig = (a: ActivityInfo, f: GigFacts) => Gig | null;
