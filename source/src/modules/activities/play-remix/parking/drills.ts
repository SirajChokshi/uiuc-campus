import type { Appearance, CharactersService } from '../../../characters/api.ts';
import { keepVariant, allowedVariants, variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { clamp, shuffled, type Rng } from '../../packs/roadtrips/routes.ts';
import type { Box, Level, Move } from '../../packs/roadtrips/rules.ts';
import { kit } from '../../plan.ts';
import { castGender, castLook, recurringLook } from '../persona.ts';

export type Quirk = 'plain' | 'crooked' | 'hog' | 'classic' | 'door' | 'clutter' | 'alarm';
export const QUIRKS: readonly Quirk[] = ['crooked', 'hog', 'classic', 'door', 'clutter', 'alarm'];
export type Tier = 'easy' | 'tight' | 'awkward';

export interface SpotSpec {
  move: Move; tier: Tier; quirk: Quirk;
    room: number;
    worth: number;
    sting: number;
}

export interface Ride { kind: VehicleKind; model: string; name: string; color: string; box: Box; quip: string }
const ride = (kind: VehicleKind, model: string, name: string, color: string, w: number, l: number, quip: string): Ride => ({ kind, model, name, color, box: { w, l }, quip });

export const RIDES = {
  hatch: ride('hatchback', 'veh_car_hatchback_small', 'hatchback', '#2f7fe0', 1.84, 4.22, 'The trusty hatchback. Small, honest, slightly dented.'),
  wagon: ride('hatchback', 'veh_car_wagon', 'wagon', '#6b7d5a', 1.84, 4.64, 'A station wagon! It’s longer than it looks. Everything is.'),
  sedan: ride('sedan', 'veh_car_sedan_fullsize', 'big sedan', '#7a1f2b', 1.91, 5.01, 'A full-size sedan. Swing wide, captain.'),
  roadster: ride('sports', 'veh_car_roadster', 'roadster', '#e0a000', 1.7, 3.99, 'A roadster! Tiny car, enormous ego.'),
  coupe: ride('sports', 'veh_car_coupe_sports', 'coupe', '#c0392b', 1.81, 4.68, 'A sports coupe. Gentle on that throttle!'),
  hot: ride('hatchback', 'veh_car_hot_hatch', 'hot hatch', '#e8621c', 1.73, 3.81, 'A hot hatch. It wants to race. Don’t let it.'),
  jeep: ride('suv', 'veh_car_suv_offroad', 'off-roader', '#4d6b53', 1.82, 3.83, 'An off-roader. This asphalt is its Everest.'),
  suv: ride('suv', 'veh_car_crossover_midsize', 'SUV', '#5c6168', 1.9, 4.81, 'A family SUV. Mind the corners. All four of them.'),
  van: ride('van', 'veh_car_van_compact', 'van', '#d8dadd', 1.8, 4.62, 'A van! Check your mirrors. Then check them again.'),
  luxe: ride('suv', 'veh_car_suv_luxury', 'luxury SUV', '#1f2226', 1.97, 5.05, 'A luxury SUV. That bumper costs more than my house.'),
};
export type RideId = keyof typeof RIDES;

export interface Guest {
  name: string; ride: RideId;
    tip: number; patience: number;
  hello: string; thanks: string; grumble: string;
    wants: Move;
}
export const GUESTS: readonly Guest[] = [
  { name: 'Dean Whitlock', ride: 'luxe', tip: 45, patience: 55, wants: 'nose', hello: 'I’m late for a ribbon cutting. Chop chop!', thanks: 'Splendid. Have a commemorative pen.', grumble: 'I missed the ribbon. Someone else cut it.' },
  { name: 'Chef Marco', ride: 'van', tip: 40, patience: 65, wants: 'back', hello: 'Back it in! The soufflés are collapsing!', thanks: 'Bellissimo! The soufflés live!', grumble: 'Flat. Like my soufflés. Like my spirit.' },
  { name: 'Bree', ride: 'roadster', tip: 35, patience: 60, wants: 'either', hello: 'My date’s already inside. Hurry, hurry!', thanks: 'You’re a lifesaver!', grumble: 'They ordered without me. Appetizers!' },
  { name: 'Professor Oakes', ride: 'wagon', tip: 30, patience: 150, wants: 'nose', hello: 'No rush. I’m observing parking behavior.', thanks: 'Fascinating. I’m citing you in my paper.', grumble: 'A long wait. Excellent data, though.' },
  { name: 'Dusty', ride: 'jeep', tip: 30, patience: 140, wants: 'either', hello: 'Whenever, dude. I’m vibing.', thanks: 'Righteous parking, my friend.', grumble: 'Still vibing. Slightly less.' },
  { name: 'Grandpa Lou', ride: 'sedan', tip: 35, patience: 130, wants: 'back', hello: 'Back her in, kid. I like a quick getaway.', thanks: 'Just like I taught your uncle.', grumble: 'In my day valets had roller skates.' },
  { name: 'Tasha', ride: 'coupe', tip: 40, patience: 100, wants: 'nose', hello: 'Somewhere I can see it from the window.', thanks: 'Perfect. I’ll be staring at it all night.', grumble: 'I could have walked. I nearly did.' },
  { name: 'The Kowalskis', ride: 'suv', tip: 35, patience: 110, wants: 'either', hello: 'We’re running late for trivia night!', thanks: 'Bonus points to you!', grumble: 'We missed the whole geography round.' },
];

export const PARKING_COACH = 'Coach Vega';
export const COACH_GENDER = castGender({ role: 'coach', name: PARKING_COACH, gender: 'female' });
export const guestLook = (g: Guest, plain: Appearance, C?: CharactersService) => {
  const look = castLook(plain, { role: 'valet guest', name: g.name, gender: castGender({ role: 'valet guest', name: g.name, seed: g.name }) }, C);
  return recurringLook(C, { name: g.name, id: `valet:${g.name}`, gender: look.gender, outfit: 'casual', backpack: false }, look, look.role);
};

export type DrillId = 'sampler' | 'valet' | 'neighbours' | 'showdown';
export const DRILLS: readonly DrillId[] = ['sampler', 'valet', 'neighbours', 'showdown'];

export interface Drill {
  id: DrillId; title: string; level: Level;
    ride: RideId;
    guests: Guest[];
    rounds: SpotSpec[][];
  brief: string; goal: string;
}

const EASY = [2.5, 2.2, 2.0], TIGHT = [1.35, 1.25, 1.15];
export function spot(move: Move, tier: Tier, level: Level, quirk: Quirk = 'plain'): SpotSpec {
  const side = move === 'parallel', back = move === 'back' ? 0.2 : 0;
  if (tier === 'easy') return { move, tier, quirk: 'plain', room: side ? [6.5, 6, 5.6][level] : EASY[level] + back, worth: 1, sting: 12 };
  if (tier === 'tight') return { move, tier, quirk: 'plain', room: side ? [5, 4.7, 4.4][level] : TIGHT[level] + back, worth: 1.4, sting: 12 };
  const room = { plain: 0, crooked: 0.25, hog: 0.3, classic: 0.35, door: 0.9, clutter: 0.35, alarm: 0.3 }[quirk];
  return { move, tier, quirk, room: side ? 5.6 : TIGHT[level] + room + back, worth: 1.4, sting: quirk === 'classic' ? 22 : quirk === 'alarm' ? 16 : 12 };
}

const pickOne = <T>(a: readonly T[], rng: Rng) => a[Math.floor(rng() * a.length)];

export function drillFor(n: number, rng: Rng): DrillId {
  if (n <= 0) return 'sampler';
  if (n === 1) return 'valet';
  if (n === 2) return 'neighbours';
  if (n === 3) return 'showdown';
  return shuffled<DrillId>(['valet', 'neighbours', 'showdown'], seeded(Math.floor((n - 4) / 3)))[(n - 4) % 3] ?? pickOne(DRILLS, rng);
}
const seeded = (k: number): Rng => { let h = (k + 7) * 2654435761; return () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296); };

export function makeDrill(id: DrillId, level: Level, rng: Rng, only?: Quirk): Drill {
  id = keepVariant('roadtrips-parking', id, DRILLS);
  if (only && !variantAllowed('roadtrips-parking', only)) only = undefined;
  const quirks = shuffled(allowedVariants('roadtrips-parking', QUIRKS), rng);
  let q = 0;
  const odd = (move: Move) => spot(move, 'awkward', level, only ?? quirks[q++ % quirks.length]);
  const easy = (move: Move) => spot(move, 'easy', level), tight = (move: Move) => spot(move, 'tight', level);
  const base = { id, level, guests: [] as Guest[] };
  switch (id) {
    case 'sampler': return { ...base, title: 'Pick your poison', ride: 'hatch',
      rounds: [[easy('either'), tight('nose')], [easy('nose'), odd('nose')], [easy(pickOne(['nose', 'either'] as const, rng)), tight(pickOne(['back', 'parallel'] as const, rng))], [easy('back'), odd('nose')]],
      brief: 'Welcome to Parking Bootcamp! Blue spots are safe. Gold spots pay more. Choose wisely!', goal: 'Take a gold spot or two and park cleanly' };
    case 'neighbours': return { ...base, title: 'Bad neighbours', ride: pickOne(['wagon', 'sedan', 'hot', 'hatch'] as const, rng),
      rounds: [[easy('nose'), odd('nose')], [easy('either'), odd('back')], [easy('back'), odd('nose')], [easy('nose'), odd(pickOne(['nose', 'back'] as const, rng))]],
      brief: 'Bad Neighbour Day! Somebody parked like a raccoon. Dare to squeeze in beside them?', goal: 'Brave the awkward spots without a scratch' };
    case 'showdown': return { ...base, title: 'High stakes', ride: pickOne(['coupe', 'roadster', 'sedan', 'wagon'] as const, rng),
      rounds: [[easy('nose'), tight('back')], [easy('back'), tight('parallel')], [easy('nose'), rng() < 0.5 ? odd('back') : tight('nose')], [easy('either'), tight('back')]],
      brief: 'High stakes today! Go for gold spots in a row and the multiplier climbs.', goal: 'Chain gold spots for a rising multiplier' };
    case 'valet': {
      const hasty = shuffled(GUESTS.filter((g) => g.patience < 80), rng), calm = shuffled(GUESTS.filter((g) => g.patience >= 120), rng), mid = shuffled(GUESTS.filter((g) => g.patience >= 80 && g.patience < 120), rng);
      const guests = shuffled([hasty[0], mid[0], calm[0]], rng);
      return { ...base, title: 'Valet rush', ride: 'hatch', guests,
        rounds: guests.map((g, i) => [easy(g.wants), i === 1 ? odd(g.wants === 'either' ? 'nose' : g.wants) : tight(g.wants === 'either' ? 'nose' : g.wants)]),
        brief: 'Valet rush! Three guests, one of you. The impatient ones stop tipping fast.', goal: 'Serve hasty guests first and take gold spots' };
    }
  }
}

export const tipLeft = (g: Guest, t: number) => Math.round(g.tip * clamp(1 - Math.max(0, t - 8) / g.patience));

export const worthOf = (s: SpotSpec, chain: number, chains: boolean) => s.worth + (chains && s.tier !== 'easy' ? 0.1 * Math.min(2, chain) : 0);

export const spotPoints = (base: number, lost: number, worth = 1, tip = 0) => Math.max(10, Math.round(Math.max(20, base - lost) * worth)) + tip;

export const marks = (id: DrillId): [number, number] => (id === 'valet' ? [90, 122] : id === 'showdown' ? [75, 108] : [72, 104]);

export const payFor = (id: DrillId, level: Level) => kit.wage(id === 'valet' ? 170 : 130, 1 + level * 0.15);
