import type { XZ } from '../../core/data.ts';
import type { Anim, Appearance } from '../characters/api.ts';
import type { FloorSurvey, InteriorRoom, RoomInfo, SurveyItem } from '../interiors/api.ts';
import { exactKind } from '../interiors/kinds.ts';
import { keepLife } from '../interiors/v2/rule-life.ts';
import { quieted } from '../interiors/v2/tpl-civic-visitors.ts';
import { Clearance } from './clearance.ts';
import { beside, dist, finish, segGap, yawTo, Walks, type Seam } from './grid.ts';
import { within } from './people-pfloor/near.ts';
import type { Trade, Wardrobe } from './wardrobe.ts';

export type Outfit = NonNullable<Appearance['outfit']>;

export interface Use {
  per: number;
  max: number;
  seated: number;
  roam: number;
  chat: number;
  min: number;
  host?: 'desk' | 'teach' | 'work' | 'coach';
  acts: Anim[];
  outfit?: Outfit;
  hours?: Hours;
  pace?: number;
  classes?: boolean;
  crew?: boolean;
  trade?: Trade;
  staffed?: [Trade, number][];
  back?: boolean;
  vague?: boolean;
  as?: string;
  floor?: boolean;
}
type Hours = 'day' | 'office' | 'study' | 'meal' | 'coffee' | 'night' | 'home' | 'shop' | 'sport' | 'always' | 'evening' | 'service' | 'late';

const IDLE: Anim[] = ['phone', 'idle', 'idle', 'check_watch', 'phone_call'];
const BROWSE: Anim[] = ['interact', 'idle', 'hands_on_hips'];

export const USES: Record<string, Use> = {
  lobby: { per: 30, max: 7, seated: 0.6, roam: 0.5, chat: 0.6, min: 18, host: 'desk', acts: IDLE },
  concourse: { per: 45, max: 12, seated: 0.35, roam: 0.7, chat: 0.6, min: 20, acts: ['phone', 'drink', 'check_watch'] },
  corridor: { per: 90, max: 5, seated: 0.15, roam: 0.85, chat: 0, min: 30, acts: ['phone', 'check_watch', 'phone_call'] },
  classroom: { per: 7, max: 16, seated: 1, roam: 0, chat: 0, min: 20, host: 'teach', acts: BROWSE, hours: 'day', classes: true },
  lecture: { per: 9, max: 24, seated: 1, roam: 0, chat: 0, min: 30, host: 'teach', acts: ['phone', 'look_around'], hours: 'day', classes: true },
  lab: { per: 22, max: 6, seated: 0.6, roam: 0.7, chat: 0.15, min: 20, host: 'work', acts: ['interact', 'interact', 'hands_on_hips', 'interact'], hours: 'office' },
  computer_lab: { per: 9, max: 14, seated: 1, roam: 0, chat: 0, min: 18, acts: ['interact', 'phone'], hours: 'study' },
  office: { per: 30, max: 2, seated: 1, roam: 0, chat: 0, min: 14, outfit: 'staff', acts: ['interact', 'phone_call'], hours: 'office' },
  open_office: { per: 16, max: 10, seated: 0.95, roam: 0.7, chat: 0.3, min: 20, outfit: 'staff', host: 'desk', acts: ['interact', 'phone_call', 'drink'], hours: 'office' },
  meeting: { per: 10, max: 8, seated: 1, roam: 0, chat: 0, min: 16, host: 'teach', acts: ['talk', 'interact'], hours: 'day', classes: true },
  library: { per: 16, max: 24, seated: 0.9, roam: 0.85, chat: 0, min: 18, host: 'desk', acts: ['interact', 'idle', 'interact'], hours: 'study', pace: 1.0 },
  lounge: { per: 18, max: 10, seated: 0.95, roam: 0, chat: 0.7, min: 18, acts: ['phone', 'drink', 'phone_call'], hours: 'home' },
  dining: { per: 11, max: 24, seated: 0.9, roam: 0.8, chat: 0.2, min: 16, host: 'desk', acts: ['interact', 'receive', 'phone', 'drink'], hours: 'meal' },
  kitchen_pro: { per: 25, max: 3, seated: 0, roam: 0.8, chat: 0, min: 20, outfit: 'staff', crew: true, acts: ['interact', 'interact', 'idle'], hours: 'meal' },
  kitchen: { per: 18, max: 3, seated: 0.7, roam: 0.6, chat: 0.4, min: 14, acts: ['interact', 'drink'], hours: 'meal' },
  gym: { per: 120, max: 8, seated: 0.1, roam: 0.3, chat: 0.6, min: 40, outfit: 'athlete', acts: ['catch_breath', 'stretch', 'hands_on_hips', 'idle'], hours: 'sport', floor: true },
  fitness: { per: 22, max: 14, seated: 0.1, roam: 0.4, chat: 0.3, min: 20, outfit: 'athlete', host: 'coach', acts: ['stretch', 'catch_breath', 'hands_on_hips', 'drink'], hours: 'sport' },
  shop: { per: 32, max: 14, seated: 0.05, roam: 0.85, chat: 0.1, min: 14, host: 'desk', acts: ['interact', 'idle', 'interact', 'hands_on_hips'], hours: 'shop', pace: 1.0 },
  cafe: { per: 12, max: 14, seated: 0.9, roam: 0.6, chat: 0.3, min: 14, host: 'desk', acts: ['drink', 'phone', 'receive'], hours: 'coffee' },
  restaurant: { per: 9, max: 18, seated: 1, roam: 0, chat: 0, min: 14, host: 'desk', acts: ['interact'], hours: 'meal' },
  bar: { per: 8, max: 20, seated: 0.7, roam: 0.35, chat: 0.85, min: 14, host: 'desk', acts: ['drink', 'drink', 'laugh', 'phone'], hours: 'night' },
  bank: { per: 22, max: 4, seated: 0.6, roam: 0.5, chat: 0, min: 16, host: 'desk', acts: ['phone', 'check_watch', 'interact'], hours: 'office' },
  clinic: { per: 25, max: 2, seated: 1, roam: 0, chat: 0, min: 12, host: 'work', outfit: 'casual', acts: ['interact', 'idle'], hours: 'office' },
  salon: { per: 10, max: 8, seated: 1, roam: 0, chat: 0, min: 14, host: 'work', acts: ['interact'], hours: 'shop' },
  laundry: { per: 22, max: 3, seated: 0.4, roam: 0.7, chat: 0, min: 14, acts: ['interact', 'pick_up', 'phone'], hours: 'home' },
  worship: { per: 40, max: 10, seated: 1, roam: 0, chat: 0, min: 30, acts: ['idle'], hours: 'day', pace: 0.9 },
  gallery: { per: 30, max: 10, seated: 0.25, roam: 0.9, chat: 0.3, min: 20, host: 'desk', acts: ['hands_on_hips', 'look_up', 'point', 'idle'], hours: 'shop', pace: 0.85 },
  theater: { per: 25, max: 20, seated: 1, roam: 0, chat: 0, min: 30, host: 'teach', acts: ['look_around', 'phone'], classes: true },
  studio: { per: 18, max: 10, seated: 0.6, roam: 0.6, chat: 0.3, min: 18, host: 'desk', acts: ['interact', 'hands_on_hips', 'interact', 'film'], hours: 'study' },
  workshop: { per: 80, max: 3, seated: 0.1, roam: 0.4, chat: 0.2, min: 40, outfit: 'staff', crew: true, acts: ['interact', 'interact', 'idle'], hours: 'office' },
  ballroom: { per: 24, max: 14, seated: 0.65, roam: 0.4, chat: 0.9, min: 30, host: 'teach', acts: ['drink', 'phone', 'laugh'] },
  game_room: { per: 14, max: 12, seated: 0.25, roam: 0.4, chat: 0.5, min: 18, acts: ['interact', 'hands_on_hips', 'laugh'], hours: 'home' },
  music: { per: 16, max: 10, seated: 1, roam: 0, chat: 0, min: 28, host: 'teach', acts: ['idle'], hours: 'day' },
  mailroom: { per: 20, max: 2, seated: 0, roam: 0.7, chat: 0, min: 16, acts: ['interact', 'idle'], hours: 'day' },
  stands: { per: 30, max: 18, seated: 1, roam: 0, chat: 0, min: 40, acts: ['clap', 'cheer', 'look_around'] },
  counter: { per: 14, max: 3, seated: 0.2, roam: 0.3, chat: 0, min: 0, host: 'desk', acts: ['phone', 'receive', 'check_watch'], hours: 'coffee' },
};

const STAGE: Use = { per: 50, max: 3, seated: 0, roam: 0, chat: 0.8, min: 25, host: 'teach', acts: ['talk', 'hands_on_hips', 'point'], hours: 'evening', classes: true };
const NIGHTLIFE: Use = { ...USES.bar, seated: 0.3, acts: ['dance', 'dance', 'drink', 'clap'], floor: true };
const STACKS: Use = { per: 50, max: 5, seated: 0.3, roam: 0.7, chat: 0, min: 18, acts: ['interact', 'idle', 'interact'], hours: 'study', pace: 1.0 };
const DANCE: Use = { per: 14, max: 10, seated: 0, roam: 0.3, chat: 0.2, min: 20, outfit: 'athlete', host: 'coach', acts: ['dance', 'stretch', 'dance', 'catch_breath'], hours: 'sport', floor: true, classes: true };
const MAKE: Use = { per: 20, max: 8, seated: 0.3, roam: 0.6, chat: 0.4, min: 20, host: 'work', acts: ['interact', 'interact', 'idle'], hours: 'study' };
const POOL: Use = { per: 300, max: 1, seated: 1, roam: 0, chat: 0, min: 40, outfit: 'athlete', acts: ['idle'], hours: 'sport' };
const BACK: Use = { per: 200, max: 1, seated: 0, roam: 0, chat: 0, min: 40, crew: true, back: true, acts: ['interact', 'interact', 'idle'], hours: 'office' };
const STUDY: Use = { per: 10, max: 6, seated: 0.95, roam: 0, chat: 0.3, min: 12, acts: ['idle', 'phone'], hours: 'study' };
const WAITING: Use = { per: 14, max: 8, seated: 0.9, roam: 0, chat: 0.3, min: 14, host: 'desk', acts: ['phone', 'idle', 'check_watch'], hours: 'office' };
const RECORDS: Use = { per: 40, max: 1, seated: 0.5, roam: 0, chat: 0, min: 14, acts: ['interact', 'idle'], hours: 'office' };
const NAMED_AS: [RegExp, string, Use][] = [
  [/^(shared )?lounge\b|shared lounge/, 'lounge', USES.lounge],
  [/maker ?space|prototyping/, 'workshop', MAKE],
  [/gallery|display space|exhibit/, 'gallery', { ...USES.gallery, host: undefined }],
  [/craft|media studio|recording/, 'studio', { ...USES.studio, host: undefined, seated: 0.6 }],
  [/reading room|quiet study|individual study/, 'library', { ...USES.library, host: undefined, max: 8 }],
  [/collaboration space|shared collaboration/, 'lounge', { ...STUDY, max: 10, seated: 0.8 }],
];
const VAGUE: Use = { per: 60, max: 2, seated: 1, roam: 0, chat: 0, min: 30, acts: ['idle', 'phone'], hours: 'day' };

const SHUT = /sally[ _]?port|holding[ _]?(cell|room|area)|(jail|prison|detention) cells?|\bjail\b|interrogat|interview room|lactation|mother'?s[ _]room|nursing room|animal (housing|enclosure|holding|care|room)|vivarium|\bcages?\b|(holding|group|calf) pens?|\bvault\b|morgue|autopsy|necropsy|cooler room|freezer room|walk-in (cooler|freezer)|\bshaft\b|(pipe|utility) chase|plenum|crawl ?space|\bvacant|unoccupied|under construction|closed (off|for|area)|simulated|rescue (bay|deck)|wind tunnel|wash tunnel|car wash|\bkennel|\bstalls? barn|\bloft\b|hay mow|lairage|operating room|surgery suite|surgical suite|dressing room|sauna|burn room|ablution|orchestra pit|silo\b|belfry|steam room|\bnursery\b|clean ?room|server room|data (hall|cent(er|re))|\bmri\b|x-ray|radiology|\bimaging\b|unconfirmed|commercial (unit|space)|\battic\b/;
const AWAY = /\b(bedrooms?|bunk ?rooms?|sleeping|bathrooms?|showers?|toilets?|changing rooms?|fitting rooms?|locker rooms?|storage|storeroom|stock ?room|stock area|supply (room|closet)|closets?|coat ?room|garage|parking|loading|receiving|backstage|staff only|employees only|dish ?room|dishwash\w*|housekeeping|linen|trash|plant room|utility room|mechanical|electrical|janitor|custodial|boiler|evidence|service rooms?|tanning|phone (room|booth)|respite|bridal|groom'?s room|pet wash|equipment wash|projection (room|booth)|control (room|booth)|autoclave|covered drive)\b/;
const BACKROOM = /^(warehouse_floor|barn_floor|greenhouse)$/;
const BAYS = /^(service_bay|apparatus_bay)$/;
const BACKNAME = /\bgarage\b|\bparking\b|loading|storage|storeroom|stock ?room|warehouse|\butility|mechanical|electrical room|janitor|custodial|boiler|\bequipment (room|bay)|\bsupply room|receiving|\bdepot\b|evidence|sterile processing|(service|vehicle|truck|repair|wash|apparatus|storage) bays?\b/;
const MAINT = /maintenance|facilit|mechanical|custodial|janitor|grounds|plant services|repair|machine shop|\bauto|fleet|service (bay|shop)|loading|warehouse|shipping|freight|receiving|\bworks\b/;

export type Setting = 'campus' | 'police' | 'medical' | 'research' | 'office' | 'works' | 'town';
export interface Venue {
  crowd: Outfit; student: number; scale: number; quiet: boolean; setting?: Setting; wardrobe?: Wardrobe;
  is?: 'empty' | 'school' | 'fire' | 'house' | 'hotel' | 'home';
  hours?: Hours;
}

function natureOf(k: string, n: string): Venue['is'] {
  if (/fire (station|department|house)/.test(n)) return 'fire';
  if (k === 'house') return 'house';
  if (/burn building|training prop|rescue prop|firemanship|funeral/.test(n) || /^(utility|tower|press_box|parking)$/.test(k)) return 'empty';
  if ((k === 'school' || /elementary|nursery school|child development|boys & girls/.test(n)) && !/university lab/.test(n)) return 'school';
  if (/hotel/.test(k)) return 'hotel';
  if (/apart|dorm|greek|residential/.test(k)) return 'home';
  return undefined;
}

function hoursOf(k: string, n: string, is: Venue['is']): Hours | undefined {
  if (is === 'fire' || /hospital/.test(k)) return 'always';
  if (is === 'school' || /^(office|civic|bank|clinic|industrial|warehouse|auto_shop|workshop|barn)$/.test(k)) return 'office';
  if (/worship|religious/.test(k)) return 'service';
  if (/theater|auditorium|performing|event/.test(k)) return 'evening';
  if (/convenience/.test(k)) return 'late';
  if (/free library|public library/.test(n)) return 'shop';
  return undefined;
}

function settingOf(k: string, fallback: string, name: string, campus: boolean): Setting {
  const n = name.toLowerCase(), all = `${k} ${fallback}`;
  if (/\bpolice\b|public safety|sheriff'?s? (office|dep)|\bsheriff\b(?! temple)|law enforcement|correctional|\bjail\b/.test(n) && !/worship|church|religious/.test(all)) return 'police';
  if (/clinic|hospital|medical/.test(all) || (!/academic|office|community|utility/.test(k) && /\bclinic\b|hospital|medical|health ?care|health center|urgent care|pediatric|dental|dentist|chiropract/.test(n))) return 'medical';
  if (/industrial|warehouse|utility|auto_shop|workshop/.test(k) && !/laborator|\blab\b|design|bake|print|glass fx|shoe|bike/.test(n)) return 'works';
  if (/^(lab|research|greenhouse)$/.test(k)) return 'research';
  if (/^(office|civic|bank)$/.test(k)) return 'office';
  return campus ? 'campus' : 'town';
}

export function venueOf(kind: string, fallback = '', name = ''): Venue {
  const k = (kind || fallback).toLowerCase();
  const n = name.toLowerCase(), is = natureOf(k, n);
  const campus = is !== 'school' && !/free library|public library/.test(n) && (/academic|research|lab|dorm|library|union|student|dining|greek|arts|recreation|gym|fieldhouse|school|observatory|univ/.test(k) || /academic|dorm|library/.test(fallback));
  const scale = /union|student_center|dining/.test(k) ? 1.3 : /industrial|warehouse|utility|barn|parking|greenhouse|press_box/.test(k) ? 0.45 : /apart|mixed_use|residential|hotel|tower/.test(k) ? 0.7 : 1;
  const setting = settingOf(k, fallback.toLowerCase(), name, campus);
  const student = setting === 'police' || setting === 'works' || is === 'school' || is === 'fire' ? 0 : setting === 'medical' ? 0.1 : setting === 'office' ? 0.1 : campus ? 0.85 : /mixed_use|cafe|bar|fast_food|apart/.test(k) ? 0.5 : 0.2;
  return { crowd: campus && student > 0.5 ? 'student' : 'casual', student, scale, setting, is, hours: hoursOf(k, n, is), quiet: is !== 'fire' && (/^(house|residential|other)?$/.test(k) && !/commercial|retail|academic/.test(fallback) || kind === 'house') };
}

const PRIVATE = new Set(['reserved', 'dorm', 'living', 'bedroom', 'hall', 'apartment', 'dining_room']);
const TRADE = new Set(['shop', 'cafe', 'restaurant', 'bar', 'dining', 'counter', 'salon', 'bank', 'fitness', 'clinic', 'laundry']);
const OWN: Record<string, Trade> = {
  classroom: 'teach', lecture: 'teach', music: 'teach', theater: 'plain', ballroom: 'office', meeting: 'office', office: 'office', open_office: 'office', bank: 'office',
  lab: 'research', library: 'library', clinic: 'medical', dining: 'food', kitchen_pro: 'food', cafe: 'food', restaurant: 'food', bar: 'food', counter: 'food',
  shop: 'retail', salon: 'plain', lobby: 'office', gallery: 'plain', studio: 'plain', workshop: 'works', fitness: 'coach',
};

export function tradeIn(kind: string, v: Venue, about = ''): Trade {
  const s = v.setting ?? 'town';
  if (v.is === 'fire') return 'fire';
  if (kind === 'counter') {
    if (/nurse|clinic|pharm|triage/.test(about)) return 'medical';
    if (/circulation/.test(about)) return 'library';
    if (/bakery|coffee|cafe|food|order counter|servery/.test(about)) return 'food';
    if (/box office|ticket|information|member services|loan counter/.test(about)) return 'office';
    if (/checkout|retail|register/.test(about)) return s === 'police' ? 'police' : 'retail';
    if (s === 'police') return 'police';
    if (s === 'medical') return 'medical';
  }
  if (s === 'police' && !/^(cafe|dining|kitchen|kitchen_pro|shop|restaurant|bar|fitness|clinic|lab)$/.test(kind)) return 'police';
  if (s === 'medical' && /^(lab|workshop|lobby|corridor)$/.test(kind)) return 'medical';
  if (kind === 'workshop') return s === 'works' || MAINT.test(about) ? 'works' : s === 'research' || s === 'campus' ? 'research' : 'plain';
  if ((kind === 'classroom' || kind === 'lecture') && (s === 'office' || s === 'works' || s === 'medical')) return 'office';
  return OWN[kind] ?? 'plain';
}

function staffedIn(kind: string, v: Venue, trade: Trade, about: string): Use['staffed'] {
  const s = v.setting ?? 'town', work = /office|meeting|classroom|lecture/.test(kind), pass = /corridor|concourse|lobby/.test(kind);
  if (v.is === 'fire') return [['fire', 1]];
  if (v.is === 'school') return [['office', 1]];
  if (s === 'police') {
    if (/office|meeting/.test(kind)) return /investigat|detective|admin|records/.test(about) && !/patrol/.test(about) ? [['office', 0.7], ['police', 0.3]] : [['police', 0.5], ['office', 0.5]];
    if (work) return [['police', 0.85], ['office', 0.15]];
    if (kind === 'corridor') return [['police', 0.7], ['office', 0.3]];
    if (pass) return [['police', 0.3]];
    if (kind === 'lounge') return [['police', 0.6], ['office', 0.4]];
    return undefined;
  }
  if (s === 'medical' && (pass || kind === 'meeting' || kind === 'lab' || kind === 'kitchen' || kind === 'classroom' || kind === 'lecture')) return [['medical', kind === 'lobby' ? 0.2 : 0.7]];
  if (kind === 'lab') return /teaching/.test(about) ? [['research', 0.3]] : [['research', 0.7]];
  if (kind === 'office' || kind === 'open_office') return [['office', 1]];
  if (kind === 'meeting' && s !== 'campus') return [['office', 0.8]];
  if ((kind === 'classroom' || kind === 'lecture') && (s === 'office' || s === 'works')) return [['office', 0.8]];
  if (kind === 'workshop' || kind === 'kitchen_pro') return [[trade, 1]];
  return undefined;
}

export const useOf = (kind: string, r: InteriorRoom, v: Venue, heard = false): Use | null => quieted(r, usualUse(kind, r, v, heard));
function usualUse(kind: string, r: InteriorRoom, v: Venue, heard: boolean): Use | null {
  const raw = (r.kind ?? '').toLowerCase(), about = `${raw} ${r.name ?? ''} ${r.use ?? ''}`.toLowerCase(), name = `${r.name ?? ''} ${r.use ?? ''}`.toLowerCase();
  if (r.home || (r.unit && !r.tenant) || PRIVATE.has(kind) || raw === 'void' || /patient|exam_room|press_box/.test(raw)) return null;
  if (kind === 'kitchen' && raw !== 'break_room' && v.is !== 'fire') return null;
  if (v.quiet && !r.tenant && ((!heard && v.is === 'house') || !TRADE.has(kind))) return null;
  if (!heard && (BAYS.test(raw) || raw === 'observatory_dome')) return null;
  if (!heard && !r.tenant) {
    if (v.is === 'empty' || raw === 'vestibule') return null;
    if (v.is === 'school' && !/^(lobby|office|open_office|meeting|kitchen|kitchen_pro)$/.test(kind)) return null;
    if (raw === 'suite' && (v.is === 'hotel' || v.is === 'home')) return null;
  }
  if (!Object.hasOwn(USES, kind)) return null;
  const label = (r.name || r.use || '').toLowerCase();
  if (SHUT.test(label) && !(r.tenant && TRADE.has(kind))) return null;
  if (!heard && AWAY.test(label) && !/office|department|cent(er|re)|college|corridor|hallway/.test(label) && !(r.tenant && TRADE.has(kind))) return null;
  const trade = tradeIn(kind, v, `${raw} ${label}`);
  let u: Use | null;
  if (BACKROOM.test(raw) || BAYS.test(raw) || (BACKNAME.test(label) && !TRADE.has(kind) && !/office|classroom|lecture|meeting|lobby|corridor|concourse|lab/.test(kind) && raw !== 'makerspace')) {
    const t: Trade = v.setting === 'police' ? 'police' : v.setting === 'medical' ? 'medical' : raw === 'greenhouse' || raw === 'barn_floor' ? 'plain' : trade === 'works' || v.setting === 'works' || MAINT.test(`${raw} ${label}`) ? 'works' : 'plain';
    return { ...BACK, trade: t, staffed: [[t, 1]] };
  }
  if (raw === 'stage' || (kind === 'theater' && /\bstage\b/.test(about))) u = { ...STAGE, floor: true };
  else if (raw === 'dance_floor' || (kind === 'bar' && /night ?club|dance/.test(label))) u = NIGHTLIFE;
  else if (raw === 'stacks') u = STACKS;
  else if (raw === 'ice_rink' || raw === 'pool') u = POOL;
  else if (raw === 'dance_studio' || (kind === 'fitness' && /\bdance\b/.test(about))) u = DANCE;
  else if (raw === 'makerspace' || (kind === 'workshop' && /maker|high_bay/.test(about))) return { ...MAKE, trade: 'research', staffed: [['research', 0.4]] };
  else if (raw === 'other' || (raw && raw !== kind && !exactKind(raw, kind) && !GUESS.test(raw))) return { ...VAGUE, trade: 'plain', vague: true };
  else {
    const named = kind === 'meeting' && NAMED_AS.find(([re]) => re.test(label) || re.test((r.use ?? '').toLowerCase()));
    if (named) return { ...named[2], as: named[1], trade: 'plain', staffed: v.setting === 'campus' || v.setting === 'research' ? undefined : staffedIn('meeting', v, trade, '') };
    if (raw === 'study_room') return { ...STUDY, trade: 'plain' };
    if (kind === 'office' && /print room|copy room|records room|file room/.test(label)) return { ...RECORDS, trade, staffed: staffedIn(kind, v, trade, '') };
    u = raw === 'waiting_room' || (kind === 'lobby' && /waiting/.test(label)) ? WAITING : raw === 'vestibule' ? { ...USES.lobby, per: 40, max: 3, host: undefined } : USES[kind];
  }
  const t = u.host === 'coach' ? 'coach' : trade;
  let hours = v.setting === 'police' && /office|lobby|corridor/.test(kind) ? 'always' : u.hours;
  if (v.hours && !(r.tenant && TRADE.has(kind)) && u !== DANCE && (SHARED.has(kind) || (v.hours === 'late' && kind === 'shop'))) hours = v.hours;
  if (v.hours === 'office' && kind === 'theater' && /council|court ?room|board/.test(label)) hours = 'office';
  if (hours === undefined && kind === 'theater') hours = 'evening';
  if (hours === undefined && (kind === 'lobby' || kind === 'corridor') && v.setting === 'campus') hours = 'day';
  if (raw === 'nurse_station') return { ...u, max: 0, hours: 'always', trade: t };
  return { ...u, hours, trade: t, staffed: staffedIn(kind, v, t, `${raw} ${name}`) };
}
const SHARED = new Set(['lobby', 'concourse', 'corridor', 'lounge', 'kitchen', 'office', 'open_office', 'meeting', 'classroom', 'lecture', 'lab', 'clinic', 'workshop', 'game_room', 'library', 'computer_lab', 'studio', 'music', 'mailroom']);
const GUESS = /lobby|foyer|entrance|atrium|reception|corridor|hallway|concourse|lecture|class|seminar|meeting|conference|office|library|reading|dining|cafeteria|cafe|coffee|restaurant|\bbar\b|\bpub\b|tavern|shop|store|retail|lounge|common|museum|gallery|gym|fitness|theat|concert|clinic|bank|salon|barber|laundry|church|sanctuary|studio|\blab/;

export function busyness(h: Hours | undefined, t: number) {
  const bump = (c: number, w: number) => { const d = Math.min(Math.abs(t - c), 24 - Math.abs(t - c)); return Math.exp(-(d * d) / (2 * w * w)); };
  const span = (a: number, b: number, low: number) => { const on = a < b ? t >= a && t < b : t >= a || t < b; return on ? 1 : low; };
  switch (h) {
    case 'day': return span(8, 18, span(18, 21, 0.15) * 0.4);
    case 'office': return span(7.5, 8, 0) * 0.6 + span(8, 17.5, 0) + span(17.5, 19, 0) * 0.4 + (t >= 19 && t < 21 ? 0.1 : 0);
    case 'shop': return span(9, 21, 0);
    case 'always': return span(7, 19, 0.7) * 0.7;
    case 'study': return 0.3 + 0.7 * span(9, 23.5, 0);
    case 'home': return t >= 1.5 && t < 6.5 ? 0.1 : 0.35 + 0.7 * Math.max(bump(13, 3), bump(20, 3));
    case 'meal': return t >= 7 && t < 22.5 ? 0.4 + 0.85 * Math.max(bump(12.3, 1.4), bump(18.5, 1.6), 0.6 * bump(8.5, 1)) : 0;
    case 'coffee': return t >= 6.5 && t < 22 ? 0.7 + 0.5 * bump(10, 3) : 0;
    case 'night': return t >= 11 && t < 18 ? 0.4 : t >= 18 || t < 2.5 ? 0.8 + 0.5 * bump(23, 2.5) : 0;
    case 'sport': return t >= 6 && t < 23 ? 0.65 + 0.5 * bump(18, 2.5) : 0;
    case 'evening': return span(18, 23, 0) + span(10, 18, 0) * 0.6;
    case 'service': return span(8.5, 14.5, 0) * 0.8 + span(14.5, 20, 0) * 0.25;
    case 'late': return span(7, 23, 0.4) * 0.9;
    default: return 0.1 + 0.9 * Math.min(1, span(8, 21, 0) + 0.6 * span(21, 24, 0));
  }
}


export interface Seat {
  at: XZ; yaw: number;
  lift: number;
  label: string;
  room: number;
  taken: boolean;
  cramped?: boolean;
  on?: string;
}

const solidLike = /^(table|cafe_table|high_table|round_table|conference_table|reading_table|desk|student_desk|bar_counter|counter|lab_bench|piano)$/;
const NAMED: Record<string, string> = { armchair: 'Sit in the armchair', sofa: 'Sit on the sofa', stool: 'Sit on the stool', bench: 'Sit on the bench', pew: 'Sit in the pew', booth: 'Sit in the booth' };
const UNFIT = /toilet|car_seat|wheel|dental|exam|bed|weight|bike|rowing|rower|machine|lounger|lifeguard|massage|carrel|child_chair/;

export function seatsOf(it: SurveyItem, near: (p: XZ, r: number) => SurveyItem[] = () => []): Seat[] {
  const [w, h, d] = it.size, src = it.src ?? it.kind;
  if (it.y > 0.3 || UNFIT.test(`${it.kind} ${src}`)) return [];
  const one = (fwd: number, right: number, top: number, label: string, yaw = it.yaw): Seat => ({ at: beside(it.at, it.yaw, fwd, right), yaw, lift: Math.max(-0.05, Math.min(0.4, top - 0.46)), label, room: it.room, taken: false });
  const row = (n: number, fwd: number, top: number, label: string, yaw = it.yaw, span = w) => Array.from({ length: n }, (_, i) => one(fwd, ((i + 0.5) / n - 0.5) * span, top, label, yaw));
  const faceTable = () => {
    const t = near(it.at, 1.6).filter((o) => solidLike.test(o.kind)).sort((a, b) => dist(a.at, it.at) - dist(b.at, it.at))[0];
    if (!t) return it.yaw;
    if (t.size[0] <= 1.5) return yawTo(it.at, t.at);
    return (it.at[0] - t.at[0]) * -Math.sin(t.yaw) + (it.at[1] - t.at[1]) * -Math.cos(t.yaw) > 0 ? t.yaw + Math.PI : t.yaw;
  };
  if (it.seats?.length) {
    const label = NAMED[it.kind] ?? 'Sit down';
    return it.seats.filter(([, y]) => y > 0.25 && y < 0.95).map(([x, y, z, turn]) => one(-z, x, y, label, it.kind === 'stool' && h - y < 0.1 ? faceTable() : it.yaw + turn));
  }
  switch (it.kind) {
    case 'chair': return w > 1.1 ? row(Math.round(w / 0.6), 0.05, 0.46, 'Sit down') : [one(0, 0, 0.46, 'Sit down')];
    case 'office_chair': return [one(0, 0, 0.49, 'Sit down')];
    case 'salon_chair': return [one(0.05, 0, 0.52, 'Sit down')];
    case 'armchair': return [one(Math.min(0.08, d * 0.1), 0, /bean/.test(src) ? 0.38 : 0.45, 'Sit in the armchair')];
    case 'sofa': return row(Math.max(2, Math.min(4, Math.round(w / 0.75))), Math.min(0.08, d * 0.1), 0.45, 'Sit on the sofa', it.yaw, w - 0.2);
    case 'stool': return h > 0.85 ? [one(0, 0, h - 0.28, 'Sit on the stool')] : [one(0, 0, Math.max(0.45, h), 'Sit on the stool', faceTable())];
    case 'bench': return row(Math.max(1, Math.min(4, Math.floor(w / 0.75 + 0.3))), 0.03, Math.min(h, 0.46), 'Sit on the bench');
    case 'seat_row': return row(Math.max(1, Math.round(w / 0.57)), 0, 0.48, 'Sit down');
    case 'pew': return row(Math.max(1, Math.floor(w / 0.7)), 0.02, 0.47, 'Sit in the pew');
    case 'booth': return d < 1.2 ? row(2, 0.08, 0.47, 'Sit in the booth') : [one(d / 2 - 0.36, 0, 0.46, 'Sit in the booth', it.yaw + Math.PI), one(-(d / 2 - 0.36), 0, 0.46, 'Sit in the booth')];
    default: return it.seat ? row(Math.max(1, Math.round(w / 0.8)), 0, 0.46, 'Sit down') : [];
  }
}

export const COUNTERS = ['counter', 'serving_counter', 'bar_counter', 'reception', 'serve_station'];
const COUNTERISH = /counter|checkout|register|kiosk|host_stand|reception|cashier/;
export const isCounter = (it: SurveyItem) => COUNTERS.includes(it.kind) || (it.kind === 'custom' && COUNTERISH.test(it.src ?? '') && !/kitchen/.test(it.src ?? ''));
export const isPassage = (d: { kind: string }) => d.kind !== 'window';
export const narrow = (q: Seam) => q.width < 3;

export interface Station { at: XZ; yaw: number;   look: XZ; kind: string; taken?: boolean }

const FACE: Record<string, [gap: number, both?: boolean]> = {
  bookshelf: [0.6], stacks: [0.55, true], gondola: [0.6, true], wall_shelf: [0.6], cooler: [0.6], display_table: [0.6, true], clothes_rack: [0.6, true],
  display_case: [0.8, true], statue: [1.6, true], art: [1.8], aquarium: [0.9], fireplace: [1.3], board: [0.8], poster: [0.9], whiteboard: [0.7], chalkboard: [0.7],
  wall_tv: [1.4], printer: [0.6], vending: [0.6], atm: [0.6], mailboxes: [0.6], cabinet: [0.6], shelf: [0.6], rack: [0.8], crates: [0.7], machine: [0.7],
  lab_bench: [0.6, true], workbench: [0.6], fume_hood: [0.6], prep_table: [0.6, true], stove: [0.6], kitchen_counter: [0.6], fridge: [0.7], washer: [0.6],
  serving_counter: [0.7], serve_station: [0.6], counter: [0.7], bar_counter: [0.7], reception: [0.7], weights: [0.9], squat_rack: [0.7], arcade: [0.55],
  pool_table: [0.7, true], ping_pong: [0.8, true], high_table: [0.55, true], easel: [0.6], piano: [0.6], climbing_wall: [1.6], stage: [1.5], table: [0.8, true],
  exam_table: [0.6, true], altar: [1.4], lockers: [0.6], weight_bench: [0.7], parallel_bars: [0.7, true], music_stand: [0.7], mixing_console: [0.6],
};
const ALIKE: [RegExp, string][] = [[/washer|dryer/, 'washer'], [/cooler/, 'cooler'], [/oven/, 'stove'], [/soft_serve|tap_wall|salad_bar/, 'serve_station'], [/music_stand/, 'music_stand'], [/mixing_console/, 'mixing_console'], [/shelf|shelving/, 'shelf'], [/workbench/, 'workbench']];
const sortOf = (it: SurveyItem) => (it.kind === 'custom' ? ALIKE.find(([re]) => re.test(it.src ?? ''))?.[1] ?? it.kind : it.kind);

const CLOSED = /^(bed|twin_bed|bunk_bed|toilet|bathtub|shower|stall|parked_car|engine_truck)$/;

const DECOR = /^(art|poster|wall_tv|fireplace)$/, SHOWN = /^(gallery|studio)$/;
const STAFFED = /^(office|open_office|lab|workshop|kitchen_pro|clinic|studio|mailroom|computer_lab|classroom|meeting)$/;
export function suits(thing: string, room: string) {
  if (SHOWN.test(room)) return thing !== 'table' || room === 'studio';
  if (DECOR.test(thing)) return thing === 'wall_tv' ? room === 'bar' || room === 'lounge' : thing === 'fireplace' ? room === 'lounge' : false;
  if (thing === 'table') return /^(studio|workshop|laundry|lab|classroom|kitchen_pro)$/.test(room);
  if (thing === 'cabinet' || thing === 'crates' || thing === 'shelf') return STAFFED.test(room) && !/classroom|meeting|computer_lab/.test(room) || (thing === 'shelf' && room === 'shop');
  if (/^(whiteboard|chalkboard)$/.test(thing)) return /^(office|open_office|lab|classroom|meeting|computer_lab|workshop)$/.test(room);
  if (/^(prep_table|stove)$/.test(thing)) return /kitchen/.test(room);
  if (thing === 'kitchen_counter' || thing === 'fridge') return /kitchen|lounge|lab|workshop/.test(room);
  if (thing === 'piano' || thing === 'stage') return /music|theater|worship/.test(room);
  if (thing === 'music_stand' || thing === 'mixing_console') return room === 'music';
  if (thing === 'exam_table') return room === 'clinic';
  if (thing === 'climbing_wall' || thing === 'weights' || thing === 'squat_rack' || thing === 'weight_bench' || thing === 'parallel_bars') return room === 'fitness' || room === 'gym';
  return true;
}
const ADMIRED = /^(lobby|concourse|corridor|ballroom)$/;


export interface Place {
  i: number;
  info: RoomInfo;
  use: Use | null;
  items: SurveyItem[];
  hosts: { at: XZ; yaw: number }[];
  guests: { at: XZ; yaw: number }[];
  joins: number[];
  ways: Seam[];
  seats?: Seat[];
  stations?: Station[];
}

function square(it: SurveyItem, st: Station, side: number, along: number) {
  const yaw = side > 0 ? it.yaw : it.yaw + Math.PI, [fx, fz] = beside([0, 0], yaw, 1), dx = st.at[0] - st.look[0], dz = st.at[1] - st.look[1];
  const ahead = dx * fx + dz * fz, off = Math.abs(dx * fz - dz * fx);
  return ahead > it.size[2] / 2 && off < Math.max(0.35, it.size[0] * (0.5 - Math.abs(along)));
}

type Pane = [XZ, XZ, number];
const side = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a: XZ, b: XZ, c: XZ, d: XZ) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

export class Hall {
  readonly survey: FloorSurvey;
  W!: Walks;
  space!: Clearance;
  places: Place[] = [];
  readonly venue: Venue;
  private buckets = new Map<number, SurveyItem[]>();
  private byId = new Map<string, number>();

  constructor(rooms: RoomInfo[], survey: FloorSurvey, venue: Venue, later = false) {
    this.survey = survey; this.venue = venue;
    this.job = this.build(rooms);
    if (!later) { finish(this.job); this.job = null; }
  }
  job: Generator<void, void> | null;

  private *build(rooms: RoomInfo[]): Generator<void, void> {
    const survey = this.survey, venue = this.venue;
    const W = (this.W = Walks.later(survey.level?.grid ?? survey.grid, rooms.length));
    while (!W.work(0)) yield;
    this.places = rooms.map((info, i) => {
      this.byId.set(info.room.id, i);
      const ok = survey.reached(i) && W.openArea(i) > 1.5;
      let use = ok && !info.room.home && info.kind !== 'reserved' ? useOf(info.kind, info.room, venue) : null;
      if (use && info.area < use.min) use = null;
      return { i, info, use, items: [], hosts: [], guests: [], joins: [], ways: [] };
    });
    for (const p of this.places) for (const d of p.info.doors) {
      const o = d.to == null ? undefined : this.byId.get(d.to);
      if (o !== undefined && !isPassage(d)) {
        const l = this.glass.get(p.i) ?? [];
        l.push([beside(d.at, d.yaw, 0, d.width / 2), beside(d.at, d.yaw, 0, -d.width / 2), o]);
        this.glass.set(p.i, l);
        continue;
      }
      if (o !== undefined && (d.kind === 'open' || d.width > 3) && !p.joins.includes(o)) p.joins.push(o);
    }
    for (const q of W.seams) {
      const A = this.places[q.a], B = this.places[q.b];
      A.ways.push(q); B.ways.push(q);
      if (!narrow(q) && !A.joins.includes(q.b)) { A.joins.push(q.b); B.joins.push(q.a); }
    }
    yield;
    const low: number[] = [];
    const items = survey.items();
    yield;
    this.space = new Clearance(W, survey);
    yield;
    for (let n = 0; n < items.length; n++) {
      const it = items[n], p = this.places[it.room];
      if (n % 400 === 399) yield;
      this.space.add(it);
      if (!p) continue;
      p.items.push(it);
      const key = this.key(it.at[0], it.at[1]), b = this.buckets.get(key);
      if (b) b.push(it); else this.buckets.set(key, [it]);
      if (!it.solid && it.y < 0.5 && it.size[1] > 0.3 && it.size[0] < 1.5 && it.kind !== 'signboard') {
        for (const [f, r] of [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) { const q = beside(it.at, it.yaw, f, r); low.push(W.idx(q[0], q[1])); }
      }
    }
    W.crowd(low);
    for (const p of this.places) if (p.use && p.items.some((it) => CLOSED.test(it.kind))) p.use = null;
    for (const n of survey.people) {
      const p = this.places[n.room];
      if (p && n.role === 'staff') p.hosts.push(n); else if (p && n.role === 'guest') p.guests.push(n);
    }
    keepLife(this, { useOf, seatsOf, suits });
  }

  private key(x: number, z: number) { return (Math.floor(x / 3) + 5000) * 10000 + Math.floor(z / 3) + 5000; }
  around = (p: XZ, r: number) => {
    const out: SurveyItem[] = [];
    for (let x = Math.floor((p[0] - r) / 3); x <= Math.floor((p[0] + r) / 3); x++) for (let z = Math.floor((p[1] - r) / 3); z <= Math.floor((p[1] + r) / 3); z++) {
      const b = this.buckets.get((x + 5000) * 10000 + z + 5000);
      if (b) for (let i = 0; i < b.length; i++) { const it = b[i]; if (within(it.at, p, r + Math.max(it.size[0], it.size[2]) / 2)) out.push(it); }
    }
    return out;
  };
  sees(a: XZ, b: XZ) {
    if (this.W.sight(a, b)) return true;
    if (!this.glass.size) return false;
    const A = this.W.roomAt(a), B = this.W.roomAt(b);
    if (A < 0 || B < 0 || A === B) return false;
    const one = this.glass.get(A);
    if (one?.some(([m, n, o]) => o === B && cross(a, b, m, n))) return true;
    return !!one?.some(([m, n, o]) => cross(a, b, m, n) && !!this.glass.get(o)?.some(([u, v, t]) => t === B && cross(a, b, u, v)));
  }
  private glass = new Map<number, Pane[]>();

  index(id: string | undefined) { return id === undefined ? -1 : this.byId.get(id) ?? -1; }

  sittable(p: Place) { return this.survey.reached(p.i) && !p.info.room.home && !PRIVATE.has(p.info.kind) && !['restroom', 'bathroom', 'locker', 'stairs', 'elevator', 'reserved'].includes(p.info.kind) && !(p.info.room.unit && !p.info.room.tenant) && !(this.venue.quiet && !p.use); }

  seats(p: Place): Seat[] {
    if (p.seats) return p.seats;
    const out: Seat[] = [];
    if (this.sittable(p)) for (const it of p.items) for (const s of seatsOf(it, this.around)) {
      if (!this.space.sit(it, s.at, s.yaw)) s.cramped = true;
      s.on = it.kind;
      out.push(s);
    }
    return (p.seats = out);
  }

  before(it: SurveyItem, gap: number, side = 1, along = 0, any = false): Station | null {
    const W = this.W, yaw = side > 0 ? it.yaw : it.yaw + Math.PI, want = beside(it.at, yaw, it.size[2] / 2 + gap, along * it.size[0]);
    const same = (k: number) => (any ? this.survey.reached(W.g.room[k]) : !W.taken(k) && (W.g.room[k] === it.room || this.places[it.room].joins.includes(W.g.room[k])) && this.space.stand(W.at(k)));
    const k = W.near(want, 0.9, same);
    if (k < 0) return null;
    const at = W.at(k), look = beside(it.at, yaw, 0, along * it.size[0]);
    return W.sight(at, beside(look, yaw, it.size[2] / 2 + Math.min(0.5, gap))) ? { at, yaw: yawTo(at, look), look, kind: sortOf(it) } : null;
  }

  stations(p: Place): Station[] {
    if (p.stations) return p.stations;
    const out: Station[] = [];
    const room = p.use?.as ?? p.info.kind;
    let admired = ADMIRED.test(room) && p.info.area > 60 ? 1 : 0;
    const list = p.items.filter((it) => FACE[sortOf(it)] && it.y < 2 && (suits(sortOf(it), room) || (it.kind === 'art' && it.size[0] >= 1 && admired-- > 0)));
    const every = Math.max(1, Math.ceil(list.length / 50));
    for (let n = 0; n < list.length; n += every) {
      const it = list[n], [gap, both] = FACE[sortOf(it)], slots = it.size[0] > 2.4 ? [-0.28, 0.28] : [0];
      for (const side of both ? [1, -1] : [1]) for (const s of slots) {
        const st = this.before(it, gap, side, s);
        if (st && !square(it, st, side, s)) continue;
        if (st && !this.inDoorway(st.at, p, -0.4) && !this.arrival(st.at, 1.8) && out.every((o) => dist(o.at, st.at) > 1.2)) out.push(st);
      }
    }
    return (p.stations = out);
  }

  outlook(p: Place, at: XZ, yaw: number) {
    if (this.W.sight(at, beside(at, yaw, 3))) return yaw;
    const c = p.info.box.center;
    if (dist(c, at) > 1.5 && this.W.sight(at, beside(at, yawTo(at, c), 2))) return yawTo(at, c);
    for (const t of [1.57, -1.57, 3.14]) if (this.W.sight(at, beside(at, yaw + t, 3))) return yaw + t;
    return yaw + Math.PI;
  }

  next(p: Place) { return [...new Set(p.ways.map((q) => (q.a === p.i ? q.b : q.a)))]; }

  inDoorway(at: XZ, r: Place, extra = 0) {
    for (const q of r.ways) if (narrow(q) && within(at, q.at, 1.7 + q.width / 2 + extra)) return true;
    for (const d of r.info.doors) if (d.kind !== 'open' && isPassage(d) && within(at, d.at, 1.5 + d.width / 2 + extra)) return true;
    return false;
  }

  arrival(at: XZ, r = 2.2) {
    for (const w of this.survey.ways) if (Math.abs(at[0] - w.land[0]) < 10 && Math.abs(at[1] - w.land[1]) < 10 && (dist(at, w.land) < r || segGap(at, w.at, w.land) < r * 0.75)) return true;
    return false;
  }

  busy(at: XZ, r: Place, extra = 0) {
    const ways = this.survey.ways;
    for (let i = 0; i < ways.length; i++) if (within(at, ways[i].land, 1.5 + extra) || within(at, ways[i].at, 1.3 + extra)) return true;
    return this.inDoorway(at, r, extra);
  }
}
