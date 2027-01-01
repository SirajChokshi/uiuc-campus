import type { Appearance } from '../../characters/api.ts';
import type { RiderMood } from '../cabby-core/api.ts';
import type { RiderAsk, RiderBook, RiderCast, RiderLines } from '../cabby-core/parts.ts';
import { calmCast, calmLines, calmMood, calmPool, knowPlaces } from '../peaceful-cabby/index.ts';
import { ERRAND } from './errand.ts';
import { GENTLE } from './gentle.ts';
import { HURRY } from './hurry.ts';
import { TEMPERS, WILD } from './moods.ts';
import { NAMES } from './names.ts';
import { hushed, placeOf, spoken, type Place } from './places.ts';
import { REGULAR } from './regular.ts';
import { STAR } from './star.ts';
import { CUES, type Cue, type Look, type Story, type Trio } from './story.ts';
import { THRILL } from './thrill.ts';
import { VIP } from './vip.ts';

export const STORIES: Record<RiderMood, readonly Story[]> = { regular: REGULAR, hurry: HURRY, gentle: GENTLE, errand: ERRAND, thrill: THRILL, vip: VIP, star: STAR };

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

export function fill(line: string, to: string, from: string): string {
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

interface Scene { to?: Place; from?: Place; hour: number; party: number; quiet: boolean }

export function fits(s: Story, c: Scene) {
  if (s.at && s.at !== c.to) return false;
  if (s.leaving && s.leaving !== c.from) return false;
  if (s.when === 'night' && !lateNight(c.hour)) return false;
  if (s.when === 'day' && !daytime(c.hour)) return false;
  if (s.group && c.party < 2) return false;
  return !(s.wild && c.quiet);
}

function weight(s: Story) {
  return (s.at || s.leaving ? 8 : 1) * (s.when === 'night' ? 5 : 1) * (s.group ? 10 : 1) * (s.wild ? 0.8 : 1);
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

function linesOf(s: Story, to: string, from: string, rng: Rng): RiderLines {
  const f = (l: string) => fill(l, to, from), all = (l: readonly string[]) => l.map(f);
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

function looksOf(s: Story, party: number, seed: number, rng: Rng): Appearance[] {
  const t = TEMPERS[s.mood], lead: Look = s.look ?? pick(t.looks, rng);
  return Array.from({ length: party }, (_, i) => ({ ...(i ? s.crew ?? (s.group ? lead : pick(t.looks, rng)) : lead), seed: seed + i * 7919 }));
}

export function createRiderBook(): RiderBook {
  const told = new Map<string, number>();
  const named: string[] = [];
  let clock = 0;

  const choose = (mood: RiderMood, c: Scene, rng: Rng) => {
    const book = calmPool(STORIES[mood]).length ? calmPool(STORIES[mood]) : calmPool(STORIES.regular);
    let pool = book.filter((s) => fits(s, c));
    if (!pool.length) pool = book.filter((s) => !s.at && !s.leaving && !s.group);
    const seen = pool.filter((s) => told.has(s.id)).sort((a, b) => told.get(b.id)! - told.get(a.id)!);
    const rest = new Set(seen.slice(0, Math.max(1, Math.ceil(pool.length * 0.6))).filter((s) => clock - told.get(s.id)! < 40));
    const fresh = pool.filter((s) => !rest.has(s));
    return draw(fresh.length ? fresh : pool, rng);
  };

  const name = (avoid: readonly string[], rng: Rng) => {
    const no = new Set(avoid.map((n) => String(n).trim().toLowerCase()));
    const open = NAMES.filter((n) => !no.has(n.toLowerCase()));
    const fresh = open.filter((n) => !named.includes(n));
    const n = pick(fresh.length ? fresh : open.length ? open : NAMES, rng);
    named.push(n);
    if (named.length > 40) named.shift();
    return n;
  };

  return {
    cast({ mood, party, to, from, hour, rng, avoid = [] }: RiderAsk): RiderCast {
      const m: RiderMood = calmMood(Object.hasOwn(STORIES, mood) ? mood : 'regular');
      const size = Math.max(1, Math.min(8, Math.round(party) || 1));
      const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
      const s = choose(m, { to: placeOf(to ?? ''), from: placeOf(from ?? ''), hour: h, party: size, quiet: hushed(to ?? '') || hushed(from ?? '') }, rng);
      told.set(s.id, clock++);
      const seed = 100000 + Math.floor(rng() * 800000);
      knowPlaces(to, from, sayable(to), sayable(from));
      return calmCast({
        rider: { name: name(avoid, rng), ...standing(s, rng), seed, mood: s.mood, tag: s.tag, hint: pick(calmLines(TEMPERS[s.mood].hints, ['Easygoing rider. Just get them there']), rng), party: size, note: s.note },
        lines: linesOf(s, sayable(to), sayable(from), rng),
        looks: looksOf(s, size, seed, rng),
      });
    },
  };
}

export const riders: RiderBook = createRiderBook();
