import { allows, peaceful, type Rough } from '../../../core/peaceful.ts';
import { fieldOf, roughOf, type Field } from './words.ts';

export interface Mission { id: string; kind?: string; name?: string; description?: string }
type Mark = Rough | boolean | undefined;
export interface Marked { theft?: boolean | (() => boolean); play?: boolean; fight?: boolean; rough?: Mark | (() => Mark); peaceful?: boolean }
export type Verdict = 'friendly' | 'rough' | 'mixed';

const ROUGH_IDS = /^(?:jobs-pursuit|garage-pickup|sparring|encounters-(?:chase|bike|joyride|getaway|prankster|scuffle))/;
const FRIENDLY_IDS = /^(?:intro|story-|jobs-(?:medic|care|fire|moving|parade|box)|inside(?:gym|night|study|union)|garage-showoff|errands-|explore-|pastimes-|quadlife-|skate-|racing-|roadtrips-|veo|cabby|gigs?-|rescue|nbike|encounters-(?:sprint|relay|search|challenge|lift|stranded))/;
const FRIENDLY_KINDS = new Set(['intro', 'story', 'delivery', 'street_race', 'bike_race', 'tour', 'collectibles', 'taxi', 'cabby', 'dash', 'photo', 'discovery', 'fire', 'firefighter', 'paramedic', 'medic', 'moving', 'parade']);
const ROUGH_WORDS = /(?:^|_)(?:fight|fights|fighter|brawl|brawling|spar|sparring|bout|boxing|boxer|scuffle|melee|combat|theft|thief|thieves|steal|stolen|heist|carjack|carjacking|joyride|joyrider|repo|shoplift|chase|pursuit\w*|patrol|stakeout|sting|takedown|prankster|getaway|escape|evade|fugitive|raid|raiders|ambush|assault|mayhem|rampage|demolition|vandal\w*|vigilante|bounty|suspect|police|cops)(?:_|$)/;
const FRIENDLY_WORDS = /(?:^|_)(?:fire|firefighter|firefighting|medic|paramedic|rescue|rover|robot|bot|balloon|balloons|kite|escape_room|food_fight|fight_song|lifeguard|ghost|tag|sport|skate|race)(?:_|$)/;
const HARD = /(?:^|_)(?:brawl|sparring|thief|theft|steal|stolen|heist|carjack|joyride|joyrider|repo|takedown|getaway|police|cops)(?:_|$)/;
const norm = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_');

export function roughName(s: string | undefined) {
  if (!s) return false;
  const n = norm(s);
  return HARD.test(n) || (ROUGH_WORDS.test(n) && !FRIENDLY_WORDS.test(n));
}

interface Judge { allowed?(m: string | Mission): boolean }
let judge: Judge | undefined;
export const judgedBy = (a: object | undefined) => { judge = a as Judge | undefined; };

function asked(m: string | Mission): boolean | undefined {
  if (typeof judge?.allowed !== 'function') return undefined;
  try { return !!judge.allowed(m); } catch { return undefined; }
}

const read = <T>(m: T | (() => T | undefined) | undefined): T | true | undefined => {
  if (typeof m !== 'function') return m;
  try { return (m as () => T | undefined)(); } catch { return true; }
};

export function marked(o: Marked | null | undefined): boolean | undefined {
  if (!o) return undefined;
  const theft = read(o.theft), rough = read(o.rough);
  if (theft === true || o.fight === true || rough) return false;
  if (o.play === true || o.peaceful === true || rough === false) return true;
  return undefined;
}
export const lawful = (o: Marked | null | undefined) => !!o && read(o.theft) === false;

const pickupKept = (id: string) => /^garage-pickup(?:$|[-:])/.test(id) && !roughName(id.slice('garage-pickup'.length)) && !/(?:^|[-_:])(?:chase|chases|ram)(?:[-_:]|$)/.test(id);
export const pickupOpen = () => asked('garage-pickup') === true;

export function missionOk(m: string | Mission | null | undefined): boolean {
  if (!m || allows('mission')) return true;
  const said = asked(m);
  if (said === false) return false;
  const mark = typeof m === 'string' ? undefined : marked(m as Marked);
  if (mark !== undefined) return mark;
  const id = typeof m === 'string' ? m : m.id ?? '', kind = typeof m === 'string' ? '' : m.kind ?? '';
  if (said && pickupKept(id)) return true;
  if (ROUGH_IDS.test(id)) return false;
  if (said) return true;
  if (FRIENDLY_IDS.test(id) && !/^(?:gigs?-)/.test(id)) return true;
  if (roughName(id) || roughName(kind)) return false;
  if (said || FRIENDLY_KINDS.has(kind) || typeof m === 'string' || fieldOf(m) !== 'street') return true;
  const r = roughOf(`${m.name ?? ''}. ${m.description ?? ''}`, fieldOf(m));
  return !r || (r === 'theft' && lawful(m as Marked));
}

export function knownFriendly(m: Mission) {
  return marked(m as Marked) === true || FRIENDLY_IDS.test(m.id) || FRIENDLY_KINDS.has(m.kind ?? '') || fieldOf(m) !== 'street' || asked(m) === true;
}

export function verdict(m: Mission | null | undefined, title: string, text: string, mark?: Marked): Verdict {
  if (!peaceful()) return 'friendly';
  const own = marked(mark);
  if (own === false) return 'rough';
  if (m && !missionOk(m)) return 'rough';
  if (own) return 'friendly';
  const field = fieldOf(m);
  const r = roughOf(title, field) ?? roughOf(text, field);
  if (!r || (r === 'theft' && lawful(mark))) return 'friendly';
  return m && knownFriendly(m) ? 'mixed' : 'rough';
}

export function talentOk(t: { id: string; name?: string; needs?: string; about?: string | ((v: number, r: number) => string); power?: readonly number[] } | null | undefined) {
  if (!t || !peaceful()) return true;
  const mark = marked(t as Marked);
  if (mark !== undefined) return mark;
  if (roughName(t.id) || roughName(t.needs) || /(?:^|_)(?:punch|jab|guard|dodge|block|knock|fist|hit|brawler|tough|armor|armour|heat|stealth|lockpick)(?:_|$)/.test(norm(`${t.id}_${t.needs ?? ''}`))) return false;
  let about = '';
  try { about = typeof t.about === 'function' ? t.about(t.power?.[0] ?? 0, 1) : t.about ?? ''; } catch { about = ''; }
  return !roughOf(`${t.name ?? ''}. ${about}`);
}

let field: Field = 'street';
export const here = () => field;
export const setHere = (f: Field) => { field = f; };
