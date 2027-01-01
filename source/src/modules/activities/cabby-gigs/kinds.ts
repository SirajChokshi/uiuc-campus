import { peaceful } from '../../../core/peaceful.ts';
import { gigHidden, knowWork } from '../peaceful-gigs/block.ts';
import type { ActivityInfo } from '../api.ts';
import type { GigCategory } from '../cabby-core/api.ts';
import type { Classify } from '../cabby-core/parts.ts';
import { packKinds } from '../packs.ts';

export const CATEGORIES: readonly GigCategory[] = ['delivery', 'moving', 'errand', 'driving', 'service', 'other'];
export const CATEGORY_NAMES: Record<GigCategory, string> = {
  delivery: 'Delivery', moving: 'Moving', errand: 'Errands', driving: 'Driving', service: 'Shifts', other: 'Odd jobs',
};

export interface Trade {
  category: GigCategory;
  label: string;
  client?: string;
  ride?: string;
  timed?: boolean;
  gold?: string;
  longer?: number;
  local?: boolean;
}

const t = (category: GigCategory, label: string, more: Partial<Trade> = {}): Trade => ({ category, label, ...more });

const KNOWN: Record<string, Trade> = {
  delivery: t('delivery', 'Food delivery', { gold: 'keep customers happy and orders fresh' }),
  errand_parcel: t('delivery', 'Mail round', { client: 'Campus Mail', ride: 'bike', gold: 'deliver nearly every parcel on time' }),
  errand_drink: t('errand', 'Party errand', { client: 'Pip', gold: 'match every drink on the first try' }),
  errand_books: t('errand', 'Library errand', { client: 'Ines', gold: 'catch the rover quickly' }),
  bookrun: t('errand', 'Library shift', { client: 'Library Circulation', timed: true, gold: 'score 3,800 points' }),
  furniture_delivery: t('moving', 'Moving', { client: 'Campus Movers', timed: true }),
  bike_share: t('moving', 'Bike share', { client: 'Veo bike share', ride: 'bike', gold: 'finish the round quickly' }),
  car_errand: t('driving', 'Car pickup', { client: 'Dez', ride: 'sedan', local: true, gold: 'bring the car in with barely a dent' }),
  parade_escort: t('driving', 'Escort', { client: 'Campus Parade Committee', timed: true }),
  paramedic: t('service', 'Paramedic', { client: 'Campus EMS', timed: true }),
  firefighter: t('service', 'Firefighting', { client: 'Campus Fire Department', timed: true, longer: 1.7 }),
  pursuit: t('service', 'Police patrol', { client: 'Campus Police', timed: true }),
};
const VARIANTS: Record<string, [RegExp, Trade]> = {
  bike_share: [/rescue|stranded/i, t('service', 'Bike rescue', { client: 'Veo bike share', ride: 'bike', timed: true })],
};

const EXCLUDED = new Set([
  'intro', 'story', 'home', 'taxi', 'cabby', 'discovery',
  'street_race', 'bike_race', 'bike_time_trial', 'dash', 'stunt_challenge', 'precision_parking', 'driving_school',
  'basketball', 'disc_catch', 'field_goals', 'volleyball', 'sparring', 'skate_session', 'drumline', 'club_fair', 'gymhoops', 'darts', 'checkers',
  'tour', 'photo', 'collectibles', 'riddle_quest', 'tour_guide', 'orienteering_challenge', 'treasure_quest', 'lantern_event', 'scenic_tour',
  'sprint_chase', 'bike_chase', 'friendly_sprint', 'parcel_favor', 'item_search', 'auto_repair', 'ride_request', 'stoplight_challenge',
  'study_scramble', 'chase', 'getaway', 'joyride_chase',
]);

const NOT_WORK_ID = /^(encounters?|random|street[_-]?events?|story|campaign|racing|races?|pastimes?|sports?|explore|exploration|skate|sparring|cabby|cabs|tutorial)[-_:]/;

const w = (words: string) => new RegExp(`(?:^|_)(?:${words})(?:_|$)`);

const NEVER = w('story|stories|chapter|campaign|episode|prologue|epilogue|intro|tutorial|onboarding|saga|finale|encounter|encounters|random|ambient|incident|favor|favour|favors|favours|taxi|cab|cabs|cabby|rideshare|ride_share|uber|lyft|heist|getaway|escape|joyride|brawl|fight|fighting|sparring|boxing|duel');
const LEISURE = w('race|races|racing|rally|sprint|dash|drift|drifting|stunt|stunts|time_trial|trial|trials|time_attack|circuit|derby|kart|karting|grand_prix|drag|marathon|parkour|obstacle|slalom|challenge|contest|competition|tournament|cup|league|match|duel|sport|sports|game|games|minigame|hoops|soccer|tennis|golf|frisbee|disc|hockey|rugby|cricket|bowling|darts|billiards|chess|checkers|cards|poker|arcade|trivia|quiz|puzzle|skate|skating|skateboard|skateboarding|swim|swimming|climb|climbing|fishing|workout|fitness|yoga|boxing|wrestling|karate|fencing|archery|tag|hide_and_seek|dance|dancing|karaoke|rhythm|drum|drums|drumline|concert|tryout|tryouts|exam|test|lesson|lessons|bootcamp|training|practice|tour|tours|sightseeing|scenic|stroll|cruise|roadtrip|road_trip|explore|exploration|exploring|discover|discovery|discoveries|hunt|hunting|scavenger|treasure|riddle|riddles|quest|collectible|collectibles|keepsake|keepsakes|orienteering|geocache|geocaching|landmark|landmarks|lore|tradition|traditions|photo|selfie|lantern|festival|picnic|hangout|social|date|home|settle|chase|joyride');
const BALL = /ball(?:_|$)/;

type Guess = [RegExp, GigCategory, string, string?];
const WORK: Guess[] = [
  [w('paramedic|medic|medics|ambulance|ems|first_aid|medical'), 'service', 'Paramedic', 'Campus EMS'],
  [w('firefighter|firefighting|fire_crew|firecrew|fire|fire_rescue|fire_brigade'), 'service', 'Firefighting', 'Fire department'],
  [w('police|patrol|cop|vigilante|pursuit|sheriff|security|guard|lifeguard'), 'service', 'Security', 'Campus Security'],
  [w('rescue|emergency|tow|towing|roadside'), 'service', 'Rescue', 'Roadside Assistance'],
  [w('moving|mover|movers|move|move_in|movein|move_out|haul|hauling|hauler|haulage|furniture|cargo|freight|removal|removals|relocate|relocation|rebalance|rebalancing|junk|porter|luggage|trucking|truck|freight_run|lugging|carrying'), 'moving', 'Moving'],
  [w('car_delivery|car_pickup|vehicle_delivery|car_errand'), 'driving', 'Car pickup'],
  [w('delivery|deliveries|deliver|courier|couriers|parcel|parcels|package|packages|mail|post|postal|postman|newspaper|newspapers|paper_route|takeout|takeaway|catering|caterer|dropoff|drop_off|shipping|dispatch|messenger|pizza|flyer|flyers|leaflet|leaflets'), 'delivery', 'Delivery'],
  [w('escort|convoy|chauffeur|shuttle|bus|bus_driver|transit|carpool|valet|repo|repossession|transport|driver|driving|drive|limo|limousine|trucker|ferry|snowplow|plow|plough|sweeper'), 'driving', 'Driving'],
  [w('repair|repairs|mechanic|fix|fixing|handyman|maintenance|clean|cleaning|cleanup|clean_up|janitor|custodian|tutor|tutoring|babysit|babysitting|petsit|petsitting|dog_walk|dog_walking|dogwalk|dogwalker|pet_care|lawn|mowing|gardening|gardener|landscaping|shovel|shoveling|shovelling|barista|waiter|waitress|server|serving|bartender|cook|cooking|chef|kitchen|cashier|retail|stocking|shelving|staff|staffing|usher|bouncer|photographer|photography|busk|busking|performer|perform|mascot|referee|umpire|coach|coaching|guide|guiding|survey|surveyor|inspection|inspector|painting|painter|construction|build|building|setup|set_up|crew|service|services|care|recycling|trash|garbage|litter|sanitation|car_wash|carwash|detailing'), 'service', 'Service'],
  [w('errand|errands|fetch|retrieve|retrieval|return|returns|pickup|pick_up|collect_order|shopping|grocery|groceries|coffee_run|food_run|run|runner|chore|chores|task|tasks|lost_and_found|lost_found|lost_property|assist|help|helping|supply|supplies'), 'errand', 'Errand'],
  [w('job|jobs|gig|gigs|shift|shifts|work|worker|temp|freelance|contract|hustle|side_hustle|odd_job|odd_jobs|oddjob|commission|bounty|volunteer|volunteering|hire|paid'), 'other', 'Odd job'],
];
const SURE = w('job|jobs|gig|gigs|shift|errand|errands|delivery|deliveries|courier|paramedic|firefighter|ambulance|escort|chauffeur|valet|moving|movers|hauling|tutor|tutoring|staffing|crew|work|worker|repair|cleanup|referee|umpire');
const WEAK = w('run|runner|drive|driving|move|post|help|helping|build|building|care|guide|guiding|coach|coaching|crew|return|returns|perform|setup|bus|truck|fire|guard|fix|clean|service|services|kitchen|cook|cooking|server|task|tasks|test');

const TOLD: [RegExp, GigCategory, string][] = [
  [/\b(paramedic|ambulance|patients)\b/i, 'service', 'Paramedic'],
  [/\b(firefight\w*|fire crew|fire truck|put out (the )?fires?)\b/i, 'service', 'Firefighting'],
  [/\b(police patrol|on patrol|patrol car|security guard|campus police)\b/i, 'service', 'Security'],
  [/\b(moving day|move[- ]in|movers?|haul\w*|furniture|cargo|freight)\b/i, 'moving', 'Moving'],
  [/\b(deliver(y|ies|ing)?|courier|parcels?|packages?|mail route|mail round|takeout|catering)\b/i, 'delivery', 'Delivery'],
  [/\b(chauffeur|escort|shuttle|valet|bus route|bus driver|drive (it|the car|them) (back )?to|tow truck)\b/i, 'driving', 'Driving'],
  [/\b(errands?|fetch|pick up (an?|the|some|their|his|her)\b|run to the store|groceries)\b/i, 'errand', 'Errand'],
  [/\b(repair\w*|clean up|tutor\w*|walk (the|a|their|his|her) dogs?|mow\w*|serve (customers|drinks|food)|work (the|as)\b|customers?|clients?)\b/i, 'service', 'Service'],
  [/\b((a|your|the|night|day|morning|evening|late|quick|short|paid) shift|shift as|gigs?|odd jobs?|side job|part[- ]time|hired|hiring|earn (some )?(cash|money|tips)|for tips|paycheck|wages?)\b/i, 'other', 'Odd job'],
];
const TOLD_NOT = /\b(chapter \d+|race (against|to|through)|rivals?|finish line|checkpoints?|prize money|first to \d+|beat (the|your|their) (record|time|score)|high score|scavenger|treasure|riddles?|sightseeing|guided (stroll|tour|walk)|explore|discover|keepsakes?|someone (just )?(grabbed|dropped|forgot|stole)|thief|tryouts?|tournament)\b/i;
const TOLD_SURE = /\b(shift|gigs?|odd jobs?|hired|hiring|courier|delivery|deliveries|errands?|customers?|clients?|paramedic|firefight\w*)\b/i;

const ICON: Record<string, [GigCategory, string]> = {
  delivery: ['delivery', 'Delivery'], bag: ['errand', 'Errand'], cross: ['service', 'First aid'], flame: ['service', 'Firefighting'],
  wrench: ['service', 'Repairs'], shield: ['service', 'Security'],
};
const PLAY_ICONS = new Set(['street_race', 'tour', 'collectibles', 'photo', 'compass', 'search', 'basketball', 'goalpost', 'frisbee', 'volleyball', 'dumbbell', 'music']);

const norm = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const FILLER = /^(job|jobs|gig|gigs|shift|work|task|mission|activity|side|the|a)$/;

function labelFor(k: string, fallback: string) {
  const words = k.split('_').filter((x) => x && !FILLER.test(x));
  const text = words.join(' ');
  if (!words.length || words.length > 3 || text.length > 20 || text.length < 3 || /\d/.test(text) || words.some((x) => x.length < 3 || x.length > 13)) return fallback;
  return text[0].toUpperCase() + text.slice(1);
}

function guess(a: ActivityInfo): Trade | null {
  const k = norm(String(a.kind ?? '')), id = String(a.id ?? '').toLowerCase();
  if (NOT_WORK_ID.test(id) || NEVER.test(k)) return null;
  const name = String(a.name ?? ''), desc = String(a.description ?? ''), text = `${name}. ${desc}`;
  if (/\bchapter \d+/i.test(text)) return null;
  const leisure = LEISURE.test(k) || BALL.test(k);
  const hit = WORK.find(([re]) => re.test(k));
  if (leisure && !SURE.test(k)) return null;
  const icon = String(packKinds.get(a.kind)?.icon ?? '');
  const told = () => TOLD.find(([re]) => re.test(name)) ?? TOLD.find(([re]) => re.test(desc));
  if (hit) {
    const [re, category, label, client] = hit;
    const word = re.exec(k)![0].replace(/^_|_$/g, '');
    if (WEAK.test(word) && !SURE.test(k) && !WORK.some(([r, c]) => c !== 'other' && r !== re && r.test(k) && !WEAK.test(r.exec(k)![0].replace(/^_|_$/g, '')))) {
      if (TOLD_NOT.test(text) && !TOLD_SURE.test(text)) return null;
      const said = told();
      if (!said) return PLAY_ICONS.has(icon) || !ICON[icon] ? null : { category: ICON[icon][0], label: labelFor(k, ICON[icon][1]) };
      return { category: said[1], label: labelFor(k, said[2]) };
    }
    if (category === 'other') {
      const said = told();
      if (said && said[1] !== 'other') return { category: said[1], label: labelFor(k, said[2]) };
    }
    return { category, label: labelFor(k, label), ...(client ? { client } : {}) };
  }
  if (PLAY_ICONS.has(icon) || (TOLD_NOT.test(text) && !TOLD_SURE.test(text))) return null;
  const said = told();
  if (said) return { category: said[1], label: labelFor(k, said[2]) };
  const byIcon = ICON[icon];
  return byIcon && /\b(help|bring|take|carry|pay|paid|earn|tips?|order)\b/i.test(text) ? { category: byIcon[0], label: labelFor(k, byIcon[1]) } : null;
}

const guessed = new Map<string, { name: string; desc: string; trade: Trade | null }>();

export function tradeOf(a: ActivityInfo): Trade | null {
  if (gigHidden(a)) return null;
  const trade = workOf(a);
  return trade && peaceful() && trade.label === 'Security' ? { ...trade, label: /lifeguard/i.test(a.kind) ? 'Lifeguard' : 'Helper', client: undefined } : trade;
}

function workOf(a: ActivityInfo): Trade | null {
  if (!a || typeof a.kind !== 'string') return null;
  if (typeof a.reward === 'number' && !(a.reward > 0)) return null;
  if (EXCLUDED.has(a.kind)) return null;
  if (Object.hasOwn(KNOWN, a.kind)) {
    if (NOT_WORK_ID.test(String(a.id ?? ''))) return null;
    const v = Object.hasOwn(VARIANTS, a.kind) ? VARIANTS[a.kind] : undefined;
    return v && v[0].test(`${a.id} ${a.name}`) ? v[1] : KNOWN[a.kind];
  }
  const key = `${a.kind}\n${a.id}`, had = guessed.get(key);
  if (had && had.name === a.name && had.desc === a.description) return had.trade;
  const trade = guess(a);
  if (guessed.size > 500) guessed.clear();
  guessed.set(key, { name: a.name, desc: a.description, trade });
  return trade;
}

knowWork((a) => !!workOf(a));

export const classify: Classify = (a) => {
  const trade = tradeOf(a);
  return trade ? { category: trade.category, label: trade.label } : null;
};
