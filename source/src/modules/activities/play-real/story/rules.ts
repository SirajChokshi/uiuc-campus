import { Patience, ramp } from '../../play-patience/patience.ts';
import type { Role, ThingKind, Offence } from '../api.ts';

export const GIVERS: Record<string, string> = { 'story-1': 'Junie', 'story-2': 'Arlo', 'story-3': 'Bea', 'story-4': 'Sal', 'story-5': 'Junie' };
const RIVAL: Record<string, Role> = { 'story-3': 'client', 'story-5': 'ally' };
const HELPED: Record<string, string[]> = { 'story-2': ['Kofi', 'Ines'], 'story-4': ['Mo'] };

export function roleFor(who: { name: string; role: string }, chapter: string | undefined): Role {
  const id = chapter ?? '';
  if (id === 'intro' || /orientation|leader|guide/i.test(who.role)) return 'client';
  if (/rival|foe|thief|opponent/i.test(who.role)) return RIVAL[id] ?? 'foe';
  if (!who.role) return HELPED[id]?.includes(who.name) ? 'client' : 'extra';
  return GIVERS[id] === who.name ? 'client' : 'ally';
}

export function greeterRole(kind: string | undefined): Role {
  if (kind === 'photo') return 'extra';
  if (kind === 'intro' || kind === 'delivery' || kind === 'taxi') return 'client';
  return 'host';
}

const RACE = /\b(race|racing|outrun|sprint|beat \w+ (there|to))\b/i;
const CHASE = /\b(chase|catch|tackle|tag|stop|grab|fight|brawl|wrestle|shove|knock)\b/i;
export const racing = (text: string | undefined) => !!text && RACE.test(text);
export const chasing = (text: string | undefined, name: string) => !!text && !!name && CHASE.test(text) && text.includes(name);

export const NUDGE = 6;

export interface Scene {
  race?: boolean;
  staged?: boolean;
  pickup?: boolean;
  temper?: Patience;
  now?: number;
}

export function forgiven(o: Offence, s: Scene) {
  if (!o.byPlayer || s.staged) return true;
  if (s.race) {
    if (o.cause !== 'punch') return true;
    if (o.ko) return false;
    const cost = ramp(Number.isFinite(o.force) ? o.force : 0.5, 0.3, 0.9, 30, 60) + (o.down ? 10 : 0);
    return (s.temper ?? new Patience()).note(cost, s.now ?? 0).mood !== 'done';
  }
  if (s.pickup && o.cause === 'vehicle') return (o.speed ?? 0) < NUDGE;
  return false;
}

const THINGS: Record<string, [ThingKind, string, string]> = {
  banner: ['gear', 'table', 'Club table'],
  guitar: ['gear', 'guitar', 'Guitar'],
  trophy: ['gear', 'statue', 'Sir Acorn'],
  rider: ['gear', 'statue', 'Sir Acorn'],
  muffins: ['gear', 'table', 'Brunch table'],
  cake: ['scenery', 'table', 'Cake table'],
  tuba: ['scenery', 'tuba', 'Tuba'],
  box: ['scenery', 'box', 'Box'],
  boxes: ['scenery', 'box', 'Boxes'],
  parcel: ['scenery', 'box', 'Parcel'],
  bag: ['scenery', 'bag', 'Bag'],
  suitcase: ['scenery', 'suitcase', 'Suitcase'],
  cutout: ['exempt', 'sign', 'Cardboard cutout'],
  crate: ['exempt', 'crate', 'Crate'],
  arch: ['exempt', 'arch', 'Balloon arch'],
  flyer: ['exempt', 'paper', 'Flyer'],
  cards: ['exempt', 'paper', 'Cards'],
  acorn: ['exempt', 'acorn', 'Acorn'],
  pennant: ['exempt', 'sign', 'Pennant'],
};
export function thingFor(kind: string, loose = false): { kind: ThingKind; what: string; name: string } {
  const [k, what, name] = THINGS[kind] ?? ['scenery', 'crate', kind];
  return { kind: loose ? 'exempt' : k, what, name };
}
