import type { XZ } from '../../../core/data.ts';
import type { Gender, GenderVoice, Pronouns } from '../../characters/api.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import type { ActivityInfo, Medal, Objective } from '../api.ts';


export type RideTier = 'standard' | 'comfort' | 'xl' | 'premier';
export type RiderMood = 'regular' | 'hurry' | 'gentle' | 'errand' | 'thrill' | 'vip' | 'star';

export interface CabbyWho {
  gender?: Gender;
  role?: string;
  voice?: GenderVoice;
  pronouns?: Pronouns;
}

export interface Rider extends CabbyWho {
  name: string;
  rating: number;
  trips: number;
  seed: number;
  mood: RiderMood;
  tag: string;
  hint: string;
  party: number;
  note?: string;
}

export interface RideStop {
  name: string;
  street?: string;
  at: XZ;
  curb: XZ;
  yaw: number;
  door: XZ;
  role?: string;
}

export interface RideOffer {
  id: string;
  rider: Rider;
  tier: RideTier;
  pickup: RideStop;
  dropoff: RideStop;
  via?: { stop: RideStop; ask: string; thanks: string; extra: number };
  pickupMetres: number;
  pickupSeconds: number;
  tripMetres: number;
  tripSeconds: number;
  fare: number;
  surge: number;
  tipUpTo: number;
  expires: number;
  window: number;
}

export interface CabbyCar {
  id: number;
  name: string;
  kind: VehicleKind;
  paint: string;
  health: number;
  tiers: RideTier[];
  seats: number;
  out: boolean;
  driving: boolean;
  distance?: number;
  callFee: number;
  blocked?: string;
}

export type DrivePhase =
  | 'offline'
  | 'toCar'
  | 'searching'
  | 'offer'
  | 'toPickup'
  | 'boarding'
  | 'riding'
  | 'dropoff'
  | 'receipt';

export interface LiveRide {
  offer: RideOffer;
  metresLeft: number;
  secondsLeft: number;
  progress: number;
  quality: number;
  stars: number;
  gauges: { name: string; value: number }[];
  viaDone: boolean;
  said?: string;
}

export interface Receipt extends CabbyWho {
  id: string;
  rider: string;
  seed: number;
  tier: RideTier;
  from: string;
  to: string;
  metres: number;
  seconds: number;
  fare: number;
  tip: number;
  bonus: number;
  total: number;
  stars: number;
  review: string;
  badges: string[];
  hour: number;
}

export interface Earnings { total: number; fares: number; tips: number; bonus: number; rides: number; metres: number; seconds: number }

export interface DriverProfile {
  rating: number;
  acceptance: number;
  streak: number;
  status: string;
  tiers: { tier: RideTier; name: string; open: boolean; needs?: string }[];
  lifetime: Earnings;
  legacy: number;
  history: Receipt[];
  compliments: { name: string; count: number }[];
}

export interface Hotspot { name: string; at: XZ; radius: number; surge: number }

export interface DriveState {
  phase: DrivePhase;
  online: boolean;
  refusal: string;
  cars: CabbyCar[];
  car: CabbyCar | null;
  offer: RideOffer | null;
  ride: LiveRide | null;
  receipt: Receipt | null;
  session: Earnings;
  stopping: boolean;
  hotspots: Hotspot[];
  summary: string;
}

export type CabbyEvent =
  | { type: 'online' } | { type: 'offline'; session: Earnings; why?: string }
  | { type: 'offer'; offer: RideOffer } | { type: 'expired'; offer: RideOffer } | { type: 'declined'; offer: RideOffer }
  | { type: 'phase'; phase: DrivePhase } | { type: 'receipt'; receipt: Receipt } | { type: 'cancelled'; why: string }
  | { type: 'message'; who: string; text: string };

export interface CabbyDrive {
  state(): DriveState;
  profile(): DriverProfile;
  subscribe(fn: (e: CabbyEvent) => void): () => void;
  goOnline(): boolean;
  goOffline(): void;
  chooseCar(id: number): boolean;
  callCar(): boolean;
  accept(id: string): boolean;
  decline(id: string): void;
  cancelRide(): void;
  dismissReceipt(): void;
  findDealer(): boolean;
  route(offer?: RideOffer): XZ[];
}


export type BookingTier = 'standard' | 'comfort';
export interface BookingPlace { id: string; name: string; at: [number, number]; note?: string }
export interface BookingQuote { place: BookingPlace; tier: BookingTier; fare: number; metres: number; seconds: number; pickupSeconds: number; affordable: boolean }
export interface BookingDriver extends CabbyWho { name: string; rating: number; trips: number; car: string; paint: string; plate: string; seed: number }
export type BookingPhase = 'idle' | 'coming' | 'waiting' | 'boarding' | 'choosing' | 'riding' | 'stopping';
export interface BookingState {
  phase: BookingPhase; refusal: string; driver: BookingDriver | null; quote: BookingQuote | null;
  pickup: [number, number] | null; car: [number, number] | null;
  metresLeft: number; secondsLeft: number; stopFare: number; summary: string;
  last: { place: string; fare: number; driver: BookingDriver } | null;
}
export interface CabbyBooking {
  state(): BookingState;
  subscribe(fn: () => void): () => void;
  places(query?: string): BookingPlace[];
  quote(place: BookingPlace, tier?: BookingTier): BookingQuote | null;
  book(place: BookingPlace, tier?: BookingTier): boolean;
  cancel(): void;
  stopHere(): void;
  skip(): void;
  rate?(stars: number, tip: number): void;
  path?(place?: BookingPlace): [number, number][];
  opener?: () => void;
}

export interface CabbyService {
  drive: CabbyDrive;
  readonly booking?: CabbyBooking;
  opener?: (tab?: 'drive' | 'ride' | 'earnings') => void;
  presents?: boolean;
}


export type GigCategory = 'delivery' | 'moving' | 'errand' | 'driving' | 'service' | 'other';

export interface GigNeed {
  label: string;
  met: boolean;
  kind: 'vehicle' | 'time' | 'rank' | 'skill' | 'other';
}

export interface Gig {
  id: string;
  kind: string;
  title: string;
  client: string;
  clientGender?: Gender;
  blurb: string;
  category: GigCategory;
  label: string;
  color: string;
  pay: number;
  estimate: boolean;
  distance: number;
  seconds: number;
  at: XZ;
  where: string;
  startsHere: boolean;
  needs: GigNeed[];
  blocked?: string;
  completions: number;
  medal?: Medal;
  featured?: boolean;
}

export type GigSort = 'best' | 'pay' | 'near' | 'quick';
export interface GigFilter { category?: GigCategory; sort?: GigSort; query?: string }

export interface GigRecord { id: string; title: string; category: GigCategory; pay: number; seconds: number; medal?: Medal; won: boolean; hour: number }
export interface GigStats { earned: number; done: number; seconds: number; byCategory: Partial<Record<GigCategory, { earned: number; done: number }>>;   history: GigRecord[] }

export interface ActiveGig { gig: Gig; objective: Objective | null; elapsed: number;   enRoute: boolean }

export type GigEvent = { type: 'changed' } | { type: 'started'; gig: Gig } | { type: 'ended'; gig: Gig; record: GigRecord };

export interface GigsService {
  list(filter?: GigFilter): Gig[];
  get(id: string): Gig | undefined;
  categories(): { id: GigCategory; name: string; count: number }[];
  accept(id: string, opts?: { travel?: boolean }): boolean;
  active(): ActiveGig | null;
  quit(): void;
  stats(): GigStats;
  saved(): Gig[];
  toggleSaved(id: string): boolean;
  subscribe(fn: (e: GigEvent) => void): () => void;
  isGig(a: ActivityInfo): boolean;
  opener?: () => void;
}

declare module '../api.ts' {
  interface ActivitiesService {
    cabby?: CabbyService;
    cabbyBooking?: CabbyBooking;
    gigs?: GigsService;
  }
}
