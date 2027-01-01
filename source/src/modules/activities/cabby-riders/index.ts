import type { Appearance } from '../../characters/api.ts';
import type { RiderMood } from '../cabby-core/api.ts';
import type { RiderAsk, RiderBook, RiderCast, RiderLines } from '../cabby-core/parts.ts';
import { decideGender, fillPronouns, firstName, personaOf, roleGender, type Gender } from '../../characters/api.ts';
import { aboutRider, isTeam, keepCast, RIDER, roleAt, sharedRole, suitsName } from '../cabby-core/gender.ts';
import { calmCast, calmLines, calmMood, calmPool, knowPlaces } from '../peaceful-cabby/index.ts';
import { ERRAND } from './errand.ts';
import { GENTLE } from './gentle.ts';
import { GROUPS } from './groups.ts';
import { HURRY } from './hurry.ts';
import { TEMPERS, WILD } from './moods.ts';
import { NAMES } from './names.ts';
import { hushed, placeOf, spoken, type Place } from './places.ts';
import { REGULAR } from './regular.ts';
import { STAR } from './star.ts';
import { CUES, LOOKS, type Cue, type Look, type Story, type Trio } from './story.ts';
import { THRILL } from './thrill.ts';
import { VIP } from './vip.ts';

const of = (mood: RiderMood, own: readonly Story[]) => [...own, ...GROUPS.filter((s) => s.mood === mood)];
export const STORIES: Record<RiderMood, readonly Story[]> = {
  regular: of('regular', REGULAR), hurry: of('hurry', HURRY), gentle: of('gentle', GENTLE), errand: of('errand', ERRAND), thrill: of('thrill', THRILL), vip: of('vip', VIP), star: of('star', STAR),
};

export const LONGEST = 90;
export const BANNED = /taxi|\bcabs?\b|cab driver|cabbie|taxicab|\bmeters?\b|dispatch/i;
const SLOT = /\{(to|from)(?:\|([^}]*))?\}/g;

type Rng = () => number;
const pick = <T>(a: readonly T[], rng: Rng): T => a[Math.min(a.length - 1, Math.floor(rng() * a.length))];
const between = ([lo, hi]: [number, number], u: number) => lo + (hi - lo) * u;

export const lateNight = (hour: number) => hour >= 22 || hour < 5;
export const daytime = (hour: number) => hour >= 7 && hour < 21;

function sayable(name: string | undefined) {
  const n = spoken(name ?? '');
  return !n || BANNED.test(n) || /[{}<>#]/.test(n) || hushed(n) ? '' : n;
}

function clip(name: string, room: number) {
  if (name.length <= room) return name;
  const cut = name.slice(0, room + 1).replace(/\s+\S*$/, '').replace(/(\s+(and|&|of|for|the|at|on|in|-))+$/i, '');
  return cut.length >= 10 && cut.length <= room ? cut : '';
}

export function fill(text: string, to: string, from: string, gender?: Gender): string {
  const line = gender ? fillPronouns(text, gender) : text;
  const slots = line.match(SLOT)?.length ?? 0;
  if (!slots) return line;
  const room = Math.floor((LONGEST - line.replace(SLOT, '').length) / slots);
  return line.replace(SLOT, (_m, k: string, alt: string | undefined, at: number) => {
    const name = clip(k === 'to' ? to : from, room);
    if (name) return name;
    const word = alt ?? (k === 'from' ? 'back there' : 'my stop');
    return at === 0 || /[.!?] $/.test(line.slice(0, at)) ? word[0].toUpperCase() + word.slice(1) : word;
  });
}

interface Scene { to?: Place; from?: Place; hour: number; party: number; quiet: boolean; house?: string; team?: string; role?: string; gender?: Gender }

const outsider = (s: Story) => !s.team && !!s.look && (s.look.outfit === 'staff' || s.look.occupation === 'visitor' || s.look.occupation === 'fan');
const plays = (s: Story) => !!s.team || s.look?.outfit === 'athlete' || (!s.look && TEMPERS[s.mood].looks.some((l) => l.outfit === 'athlete'));

function roleOf(s: Story, c: Scene) {
  if (s.role) return s.role;
  if (c.role) return c.role;
  if (!outsider(s)) {
    if (c.team && plays(s)) return c.team;
    if (c.house) return c.house;
  }
  return s.look?.occupation ?? s.look?.outfit ?? RIDER;
}

export function fits(s: Story, c: Scene) {
  if (s.only === 'greek' && (!c.house || roleGender(c.house) !== roleGender(s.role))) return false;
  if (s.only === 'team' && !c.team) return false;
  if (s.role && c.role && roleGender(s.role) !== roleGender(c.role)) return false;
  if (c.gender && !roleGender(c.role) && roleGender(s.role) && roleGender(s.role) !== c.gender) return false;
  if (s.at && s.at !== c.to) return false;
  if (s.leaving && s.leaving !== c.from) return false;
  if (s.when === 'night' && !lateNight(c.hour)) return false;
  if (s.when === 'day' && !daytime(c.hour)) return false;
  if (s.group && c.party < 2) return false;
  return !(s.wild && c.quiet);
}

function weight(s: Story) {
  return (s.only ? 6 : 1) * (s.at || s.leaving ? 8 : 1) * (s.when === 'night' ? 5 : 1) * (s.group ? 10 : 1) * (s.wild ? 0.8 : 1);
}

function draw(pool: readonly Story[], rng: Rng): Story {
  let u = rng() * pool.reduce((a, s) => a + weight(s), 0);
  for (const s of pool) if ((u -= weight(s)) < 0) return s;
  return pool[pool.length - 1];
}

function some(list: readonly string[], n: number, rng: Rng): string[] {
  const left = [...list], out: string[] = [];
  while (out.length < n && left.length) out.push(left.splice(Math.min(left.length - 1, Math.floor(rng() * left.length)), 1)[0]);
  return out;
}

function linesOf(s: Story, to: string, from: string, rng: Rng, gender: Gender): RiderLines {
  const f = (l: string) => fill(l, to, from, gender), all = (l: readonly string[]) => l.map(f);
  const t = TEMPERS[s.mood].say;
  const cue = (k: Cue) => {
    const own = s.say?.[k], wild = s.wild ? WILD[k] : undefined;
    return all([...(own ? [own] : []), ...(wild ? [pick(wild, rng)] : []), ...some(calmLines(t[k]), own ? 2 : 3, rng)]);
  };
  const cues = Object.fromEntries(CUES.map((k) => [k, cue(k)])) as Record<Cue, string[]>;
  return {
    text: all(s.text), hail: f(s.hail), hello: f(s.hello), chat: all(s.chat), ...cues,
    bye: all(s.bye) as Trio, review: all(s.review) as Trio,
    ...(s.favor ? { favor: { ask: f(s.favor[0]), thanks: f(s.favor[1]) } } : {}),
  };
}

function standing(s: Story, rng: Rng) {
  const t = TEMPERS[s.mood];
  const trips = Math.round(t.trips[0] * (t.trips[1] / t.trips[0]) ** rng());
  const u = 1 - rng() ** 2.2 * (trips < 20 ? 0.5 : 1);
  const r = s.wild ? between([3.6, 4.3], rng()) : between(t.rating, u);
  return { rating: Math.round(r * 100) / 100, trips };
}

function looksOf(s: Story, party: number, seed: number, rng: Rng, gender: Gender, role: string, team?: string): Appearance[] {
  const t = TEMPERS[s.mood], lead: Look = s.look ?? (isTeam(role) ? LOOKS.athlete : pick(t.looks, rng));
  const shared = sharedRole(role);
  return Array.from({ length: party }, (_, i) => {
    const l = i ? s.crew ?? (s.group || shared ? lead : pick(t.looks, rng)) : lead, own = seed + i * 7919;
    const mine = i && !shared ? (team && l.outfit === 'athlete' ? team : l.occupation ?? l.outfit ?? RIDER) : role;
    return { ...l, seed: own, gender: i && !shared ? decideGender({ role: mine, seed: own }) : gender, role: mine };
  });
}

export function createRiderBook(): RiderBook {
  const told = new Map<string, number>();
  const named: string[] = [];
  let clock = 0;

  const choose = (mood: RiderMood, c: Scene, rng: Rng) => {
    const book = calmPool(STORIES[mood]).length ? calmPool(STORIES[mood]) : calmPool(STORIES.regular);
    let pool = book.filter((s) => fits(s, c));
    if (!pool.length) pool = book.filter((s) => !s.at && !s.leaving && !s.group && !s.only);
    const seen = pool.filter((s) => told.has(s.id)).sort((a, b) => told.get(b.id)! - told.get(a.id)!);
    const rest = new Set(seen.slice(0, Math.max(1, Math.ceil(pool.length * 0.6))).filter((s) => clock - told.get(s.id)! < 40));
    const fresh = pool.filter((s) => !rest.has(s));
    return draw(fresh.length ? fresh : pool, rng);
  };

  const name = (gender: Gender, avoid: readonly string[], rng: Rng) => {
    const no = new Set(avoid.map((n) => String(n).trim().toLowerCase()));
    const open = NAMES.filter((n) => suitsName(n, gender) && !no.has(n.toLowerCase()));
    const fresh = open.filter((n) => !named.includes(n));
    const n = firstName(gender, Math.floor(rng() * 1e9), fresh.length ? fresh : open.length ? open : NAMES);
    named.push(n);
    if (named.length > 40) named.shift();
    return n;
  };

  return {
    cast({ mood, party, to, from, hour, rng, avoid = [], fromRole, toRole, gender, role: asked }: RiderAsk): RiderCast {
      const m: RiderMood = calmMood(Object.hasOwn(STORIES, mood) ? mood : 'regular');
      const size = Math.max(1, Math.min(8, Math.round(party) || 1));
      const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
      const ends = [fromRole || roleAt(from), toRole || roleAt(to)].filter((k) => roleGender(k) && (!gender || roleGender(k) === gender));
      const c: Scene = {
        to: placeOf(to ?? ''), from: placeOf(from ?? ''), hour: h, party: size, quiet: hushed(to ?? '') || hushed(from ?? ''),
        house: asked ? (isTeam(asked) ? undefined : asked) : ends.find((k) => !isTeam(k)),
        team: asked ? (isTeam(asked) ? asked : undefined) : ends.find(isTeam), role: asked, gender,
      };
      const s = choose(m, c, rng);
      told.set(s.id, clock++);
      const seed = 100000 + Math.floor(rng() * 800000);
      const given = roleOf(s, c), g = decideGender({ gender, role: given, seed });
      const role = s.team && !roleGender(given) ? (g === 'female' ? 'womens_team' : 'mens_team') : given;
      const who = personaOf({ gender: g, role, name: name(g, avoid, rng), seed });
      const rider = {
        name: who.name, gender: who.gender, role, ...standing(s, rng), seed, mood: s.mood, tag: fillPronouns(s.tag, who.gender),
        hint: pick(calmLines(TEMPERS[s.mood].hints, ['Easygoing rider. Just get {him} there']), rng), party: size, note: fillPronouns(s.note, who.gender),
      };
      rider.hint = aboutRider(rider.hint, rider);
      knowPlaces(to, from, sayable(to), sayable(from));
      return calmCast(keepCast({
        rider, lines: linesOf(s, sayable(to), sayable(from), rng, who.gender),
        looks: looksOf(s, size, seed, rng, who.gender, role, c.team),
      }));
    },
  };
}

export const riders: RiderBook = createRiderBook();
