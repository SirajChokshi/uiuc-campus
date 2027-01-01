import { fillPronouns } from '../../../characters/api.ts';
import { FALLBACK, fill, type Shelf } from '../book.ts';
import type { Answer, Lines, Offered, Pitch } from '../types.ts';

export interface Facts { name: string; place: string; pay: string; dist: string; about: string; words?(s: string): string }

const NOWHERE = '\u0000';
const NUMBERED = /^(.+?)[-_.:#]?\d+$/;
const probe = (id: string, kind: string): Offered => ({ id, kind, name: '', description: '', at: [0, 0], reward: 0, done: false });

const text = (s: unknown): s is string => typeof s === 'string' && !!s.trim();
export const lines = (l: unknown): string[] => (typeof l === 'string' ? [l] : Array.isArray(l) ? l : []).filter(text);
const answer = (a: unknown): a is Answer => !!a && text((a as Answer).say);
const sets = (l: unknown): string[][] => (Array.isArray(l) ? (l.every((x) => typeof x === 'string') ? [l] : l) : []).map(lines).filter((x) => x.length);

export class Catalog {
  private shelf: Shelf;
  private stock: readonly Pitch[];
  constructor(shelf: Shelf) {
    this.shelf = shelf;
    this.stock = this.raw(probe(NOWHERE, NOWHERE));
  }
  private raw(a: Offered): readonly Pitch[] {
    try { const l = this.shelf.pitches(a); return Array.isArray(l) ? l : []; } catch { return []; }
  }
  private own(a: Offered) {
    const l = this.raw(a);
    return l === this.stock || (l.length && l[0] === this.stock[0]) ? [] : l.filter((p) => p && typeof p === 'object');
  }
  written(a: Offered, key = a.id, aliases: readonly string[] = []): readonly Pitch[] {
    const ids = new Set([a.id, key]);
    const stem = NUMBERED.exec(a.id)?.[1];
    if (a.dynamic && stem) { ids.add(stem); for (const i of aliases) if (NUMBERED.exec(i)?.[1] === stem) ids.add(i); }
    for (const id of ids) {
      if (!id) continue;
      const l = this.own({ ...pick(a), id, kind: NOWHERE });
      if (l.length) return l;
    }
    return this.own({ ...pick(a), id: NOWHERE });
  }
}
const pick = (a: Offered): Offered => ({ id: a.id, kind: a.kind, name: a.name, description: a.description, at: a.at, reward: a.reward, done: a.done, dynamic: a.dynamic });

const NOISE = /^(For gold|Best:|Up next as|Played at|\d+ of \d+ levels|(Bronze|Silver|Gold)\b.*\d|(Hold|Press|Tap) [A-Z])|\b(Hold|Press|Tap) (Shift|Space|Ctrl|[A-Z]\b)|\([A-Z]( on foot)?\)|\bwith [A-Z] on foot\b|\{(?:key|press|hold):\w+/;

const sentences = (d: string) => (String(d ?? '').replace(/\s+/g, ' ').replace(/\s*\([^)]*chapter[^)]*\)/i, '').trim().match(/.*?[.!?]+["”’)]?(?=\s|$)|.+$/g) ?? []).map((s) => s.trim()).filter(Boolean);
export function about(description: string, most = 170) {
  const all = sentences(description);
  const good = all.filter((s) => !NOISE.test(s));
  let out = '';
  for (const s of good.length ? good : all.filter((q) => !/\{(?:key|press|hold):/.test(q))) {
    if (out && out.length + s.length + 1 > most) break;
    out = out ? `${out} ${s}` : s;
  }
  if (out.length > most + 40) out = `${out.slice(0, most).replace(/[\s,;:]+\S*$/, '')}…`;
  return out;
}

export const plainName = (s: string) => String(s ?? '').replace(/\s*[·•|-]\s*(Level|Lvl|Lv\.?)\s*\d+\s*$/i, '').trim() || 'Something fun';
export const plainPlace = (s: string) => (!text(s) || /^campus$/i.test(s.trim()) ? 'campus' : s.trim());

type Fact = Exclude<keyof Facts, 'words'>;
const STAND_IN: Record<Fact, string> = { name: 'this', place: 'campus', pay: 'some cash', dist: 'a couple minutes', about: '' };

export function say(s: string, v: Partial<Facts>) {
  const full: Record<string, string> = {};
  for (const k of Object.keys(STAND_IN) as Fact[]) full[k] = v[k] || STAND_IN[k];
  const said = fill(String(s ?? ''), full), out = v.words ? v.words(said) : said;
  return out.replace(/\{(\w+)\}/g, (m) => (!v.words && fillPronoun(m) ? m : '')).replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
}

const fillPronoun = (m: string) => fillPronouns(m, 'female') !== m;

export function bubbles(l: unknown, v: Partial<Facts>): string[] {
  const all = lines(l);
  const fits = all.filter((s) => !(['pay', 'dist', 'about'] as const).some((k) => !v[k] && s.includes(`{${k}}`)));
  return (fits.length ? fits : all).map((s) => say(s, v)).filter(Boolean);
}


const ART_FOR: [RegExp, string][] = [
  [/food|delivery|pizza/, 'pizza'], [/coffee/, 'coffee'], [/furniture|moving/, 'couch'], [/parcel|mail|errand/, 'boxes'],
  [/bike|veo|cycl/, 'bike'], [/skate/, 'skate'], [/race|car|driv|stunt|park|scenic|pursuit|medic|fire/, 'car'],
  [/book|study|dash|exam|class/, 'books'], [/drum|band|music|parade/, 'band'], [/party|drink/, 'party'],
  [/basket|volley|field_goal|disc|sport/, 'trophy'], [/tour|photo/, 'quad'], [/treasure|riddle|orient|collect/, 'map'],
  [/club|fair/, 'flyer'], [/home/, 'couch'], [/lantern/, 'sunset'],
];
export const artFor = (kind: string) => ART_FOR.find(([re]) => re.test(kind))?.[1];

const WON: Lines[] = [['Thanks for showing up out there!'], ['Good to have you along. Come back any time.'], ['That’s one for the books. Thanks for joining in!']];
const LOST: Lines[] = [['Rough one. Happens to everybody.'], ['So close! Next time for sure.']];
const ASK: Answer = { say: 'what’s the deal exactly?' };

export function details(description: string, said: readonly string[], v: Facts, dynamic: boolean): string[] {
  const told = said.join(' '), out: string[] = [];
  const rest = sentences(description).filter((s) => !NOISE.test(s) && !told.includes(s.replace(/…$/, '')));
  const more = about(rest.join(' '), 150);
  if (more) out.push(more);
  const where = dynamic ? 'You can start right where you are.' : v.dist ? (v.place === 'campus' ? `It’s about ${v.dist} from you.` : `It’s at ${v.place}, about ${v.dist} from you.`) : '';
  const pays = v.pay && !told.includes(v.pay) ? `Pays around ${v.pay}.` : '';
  const tail = [where, pays].filter(Boolean).join(' ');
  if (tail) out.push(tail);
  return out;
}

export const STOCK: readonly Pitch[] = [
  { from: FALLBACK.id, open: ['Heads up: {name} is happening now.', '{about}'],
    accept: [{ say: 'I’m in, on my way', back: ['See you there!'], react: '👍' }], ask: ASK,
    later: { say: 'Maybe later, kinda slammed rn', back: ['No worries, it’ll be around.'] },
    decline: { say: 'gonna pass on this one', back: ['All good. We’ll keep an eye out for something else.'] }, won: WON, lost: LOST },
  { from: FALLBACK.id, open: ['Got a free minute? There’s a spot open for {name}.', '{about}', 'Pays {pay}, by the way.'],
    accept: [{ say: 'say less, I’m there', back: ['Love that. Have fun!'], react: '❤️' }], ask: ASK,
    later: { say: 'rain check? mid-cram session', back: ['Go study. It’ll keep.'] },
    decline: { say: 'not really my thing tbh', back: ['Fair enough!'] }, won: WON, lost: LOST },
  { from: FALLBACK.id, open: ['Fresh on the board: {name}', '{about}'],
    accept: [{ say: 'ok that sounds fun, count me in', back: ['You’re on the list!'], react: '‼️' }], ask: ASK,
    later: { say: 'maybe in a bit', back: ['Text back whenever.'] },
    decline: { say: 'I’ll sit this one out', back: ['Noted!'] }, won: WON, lost: LOST },
  { from: FALLBACK.id, open: ['Psst. {name}.', '{about}'],
    accept: [{ say: 'why not, let’s do it', back: ['That’s the spirit.'], react: '😂' }], ask: ASK,
    later: { say: 'can’t right now, ask me later?', back: ['Will do.'] },
    decline: { say: 'hard pass, sorry', back: ['No hard feelings.'] }, won: WON, lost: LOST },
];

export interface Ready {
  from: string; by?: string; open: string[]; art?: string; pin?: boolean;
  accept: Answer[]; later: Answer; decline?: Answer; ask?: Answer; won: string[][]; lost: string[][];
  stock: boolean;
}

export function ready(p: Pitch | undefined, o: { kind: string; known(id: string): boolean; stock?: boolean }): Ready {
  const base = STOCK[0], q = (p ?? base) as Partial<Pitch>;
  const from = text(q.from) && o.known(q.from) ? q.from : FALLBACK.id;
  const accept = (Array.isArray(q.accept) ? q.accept : []).filter(answer).slice(0, 2);
  const later = answer(q.later) ? q.later : base.later;
  const decline = answer(q.decline) && q.decline.say.trim() !== later.say.trim() ? q.decline : undefined;
  const open = lines(q.open);
  const r: Ready = {
    from, open: open.length ? open : [...base.open], accept: accept.length ? accept : [...base.accept], later,
    won: sets(q.won), lost: sets(q.lost), stock: !!o.stock || !p,
  };
  if (text(q.by) && from === q.from && o.known(q.by)) r.by = q.by;
  if (decline) r.decline = decline;
  if (answer(q.ask)) r.ask = q.ask;
  const art = text(q.art) ? q.art : r.stock ? artFor(o.kind) : undefined;
  if (art) r.art = art;
  if (typeof q.pin === 'boolean') r.pin = q.pin;
  return r;
}

export const WORK_ASKS = ['Got anything going on?', 'Anything fun happening?', 'Got something for me to do?', 'What’s going on right now?'];
export const NO_WORK: Lines[] = [
  ['Nothing right now. I’ll text you if something comes up.'],
  ['All quiet on my end. Check back in a bit?'],
  ['Not at the moment. You’ll be the first to know.'],
];
export const BUSY_NOW: Lines = ['Looks like you’ve got your hands full. Text me after.'];
export const FELL_THROUGH: Lines = ['Never mind, that fell through. Sorry!'];
export const ONE_MORE: Lines = ['There’s another one if you’re up for it.'];

export function speaker<C extends { id: string; name: string }>(members: readonly C[], ask: string, back: readonly string[], rng: () => number): C | undefined {
  const named = (s: string) => members.find((m) => {
    const n = m.name.replace(/^(Auntie|Uncle|Coach|Captain|Chief|Sergeant|Nurse|Marshal|Big|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)\s+/i, '').split(/[\s(]/)[0].replace(/[^\p{L}'’-]/gu, '');
    return n.length > 1 && new RegExp(`(^|[^\\p{L}])${n}($|[^\\p{L}])`, 'iu').test(s);
  });
  return named(ask) ?? named(back.join(' ')) ?? members[Math.floor(rng() * members.length) % Math.max(1, members.length)];
}
export const BOARD = { none: ['Nothing new on the board right now. Check back soon!'] as Lines, busy: ['Finish up what you’re doing and check back!'] as Lines, gone: ['Sorry, that one just came off the board.'] as Lines };

export const LATE_ASKS = ['Sorry, just saw this. Is it still on?', 'Hey, am I too late for that?', 'Did I miss it, or is that still happening?'];
export const LATE_YES: Lines[] = [['Yep, still on. You in?'], ['Still happening! Want in?'], ['You’re just in time. Interested?']];
export const LATE_NO = 'Actually, I can’t make it after all';
