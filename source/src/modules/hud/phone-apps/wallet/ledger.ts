import { clock, grouped, money } from '../../util.ts';

export const KEEP = 15;
export const REPEAT = 45;
const TOGETHER = 1;
const LONGEST = 40;

export type Kind = 'job' | 'find' | 'stunt' | 'bonus' | 'sale' | 'food' | 'drink' | 'shop' | 'care' | 'fit' | 'ride' | 'car' | 'fine' | 'gear' | 'other';
const KINDS: readonly Kind[] = ['job', 'find', 'stunt', 'bonus', 'sale', 'food', 'drink', 'shop', 'care', 'fit', 'ride', 'car', 'fine', 'gear', 'other'];

export interface Entry {
  cents: number;
  why: string;
  at: number;
  minute: number;
  count: number;
  bonus: number;
  kind?: Kind;
}

type Packed = (number | string)[];

export interface Store { load<T>(key: string, fallback: T): T; store(key: string, value: unknown): void }
const KEY = 'wallet';

const RIDER = /^(Tip|Reputation bonus|Job chain|Well prepared|Explorer[’']s grant)$/;
const APART = /^Level \d+ reward$/;

export const tidy = (why: unknown) => {
  const s = typeof why === 'string' ? why.replace(/\s+/g, ' ').trim() : '';
  return s.length > LONGEST ? `${s.slice(0, LONGEST - 1).trimEnd()}…` : s;
};
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);

export function pack(list: readonly Entry[]): Packed[] {
  return list.map((e) => {
    const p: Packed = [e.cents, e.why, e.at, e.minute, e.count > 1 ? e.count : 0, e.bonus, e.kind ? KINDS.indexOf(e.kind) + 1 : 0];
    while (p.length > 4 && p[p.length - 1] === 0) p.pop();
    return p;
  });
}

export function unpack(v: unknown): Entry[] {
  if (!Array.isArray(v)) return [];
  const out: Entry[] = [];
  for (const p of v) {
    if (!Array.isArray(p) || !int(p[0])) continue;
    const kind = KINDS[int(p[6]) - 1];
    out.push({ cents: int(p[0]), why: tidy(p[1]), at: Math.max(0, int(p[2])), minute: ((int(p[3]) % 1440) + 1440) % 1440, count: Math.max(1, int(p[4])), bonus: Math.max(0, int(p[5])), ...(kind ? { kind } : {}) });
    if (out.length === KEEP) break;
  }
  return out;
}

export function record(list: Entry[], delta: number, reason: unknown, played: number, hour: number): Entry | undefined {
  const cents = Math.round(delta * 100);
  if (!Number.isFinite(cents) || !cents) return;
  const why = tidy(reason), at = Math.max(0, Math.floor(played || 0)), minute = Math.floor((((hour || 0) % 24) + 24) % 24 * 60 + 1e-6) % 1440;
  const within = (e: Entry, s: number) => at >= e.at && at - e.at <= s && Math.sign(e.cents) === Math.sign(cents);

  if (cents > 0 && !APART.test(why)) {
    const now: Entry[] = [];
    for (const e of list) { if (!within(e, TOGETHER)) break; if (!APART.test(e.why)) now.push(e); }
    if (RIDER.test(why)) {
      const host = now.find((e) => !RIDER.test(e.why));
      if (host) { host.cents += cents; host.bonus += cents; return host; }
    } else if (why) {
      const riders = now.filter((e) => RIDER.test(e.why));
      if (riders.length) {
        const bonus = riders.reduce((t, e) => t + e.cents, 0);
        for (const e of riders) list.splice(list.indexOf(e), 1);
        return join(list, { cents: cents + bonus, why, at, minute, count: 1, bonus });
      }
    }
  }
  return join(list, { cents, why, at, minute, count: 1, bonus: 0 });
}

function join(list: Entry[], e: Entry): Entry {
  const last = list[0];
  if (last && last.why === e.why && Math.sign(last.cents) === Math.sign(e.cents) && e.at >= last.at && e.at - last.at <= REPEAT) {
    last.cents += e.cents; last.bonus += e.bonus; last.count++; last.at = e.at; last.minute = e.minute;
    return last;
  }
  list.unshift(e);
  if (list.length > KEEP) list.length = KEEP;
  return e;
}

export class Ledger {
  readonly list: Entry[];
  version = 0;
  private s: Store;
  private last?: { e: Entry; cents: number };

  constructor(s: Store) { this.s = s; this.list = unpack(s.load<unknown>(KEY, [])); }

  add(delta: number, reason: unknown, played: number, hour: number) {
    const e = record(this.list, delta, reason, played, hour);
    if (!e) return;
    this.last = { e, cents: Math.round(delta * 100) };
    this.save();
  }

  bought(price: number, kind: Kind) {
    const l = this.last;
    this.last = undefined;
    if (!l || l.cents !== -Math.round(price * 100) || l.e.kind === kind) return;
    l.e.kind = kind;
    this.save();
  }

  private save() { this.version++; this.s.store(KEY, pack(this.list)); }
}


const DRINK = /coffee|latte|brew|espresso|cappuccino|americano|mocha|\btea\b|boba|chai|soda|lemonade|smoothie|shake|slushie|drink|water|juice|spritzer|cider|cocoa|refresher|float|frappe|kombucha/i;
const FOOD = /pizza|slice|burger|fries|taco|burrito|bowl|noodle|ramen|sandwich|\bsub\b|wrap|wings|tenders|chicken|salad|soup|curry|dumpling|bagel|donut|muffin|cookie|meal|plate|platter|nachos|sushi|gyro|falafel|shawarma|rice|pasta|cereal|tray|scoop|sundae|cake|pie|granola|snack|breakfast|lunch|dinner|brunch|pancake|waffle|chips|bread|rolls|knots|hummus|fruit|special/i;

const SPENT: [RegExp, Kind][] = [
  [/^cabby gold badge$/i, 'gear'],
  [/^tip for /i, 'ride'],
  [/\bfine\b|ticket|docked|impound|tow(ing)?\b/i, 'fine'],
  [/medical|hospital|clinic|first aid|bandage|check-up|vitamin/i, 'care'],
  [/\bveo\b|rental|\bfare\b|\bride\b|\bcab\b|cabby|\bbus\b|scooter|bike share/i, 'ride'],
  [/respray|repair|\bcar\b|roadside|full cover|purchase$|garage|underglow|glow|smoke|engine|brakes|tires|tyres|handling|turbo|suspension|nitro|reinforced frame|dash cam/i, 'car'],
  [/talent|liner|lecture notes|seats|punch cards|livery|gear|upgrade/i, 'gear'],
  [/workout|gym|yoga|class\b|climb|swim/i, 'fit'],
];
const EARNED: [RegExp, Kind][] = [
  [/^(keepsake|discovery)/i, 'find'],
  [/stunt/i, 'stunt'],
  [/^Level \d+ reward$|bonus|^tip$|job chain|grant|well prepared|reward$/i, 'bonus'],
  [/^sold\b|refund/i, 'sale'],
  [/\bfare\b|taxi|cabby|\bride\b/i, 'ride'],
];

export function kindOf(e: Pick<Entry, 'cents' | 'why' | 'kind'>): Kind {
  if (e.kind) return e.kind;
  if (!e.why) return 'other';
  for (const [re, k] of e.cents > 0 ? EARNED : SPENT) if (re.test(e.why)) return k;
  if (e.cents > 0) return 'job';
  return DRINK.test(e.why) ? 'drink' : FOOD.test(e.why) ? 'food' : 'shop';
}

export function shopKind(shop: string | undefined, item: string, name = ''): Kind {
  if (/^(perk_|outfit_)/.test(item)) return 'shop';
  if (/firstaid|bandage|care|vitamin|checkup/.test(item)) return 'care';
  if (shop === 'pharmacy' || shop === 'clinic') return DRINK.test(name) ? 'drink' : 'care';
  if (DRINK.test(name) || /drip|latte|brew|boba|matcha|tea$|soda|lemonade|smoothie|mocktail|slushie|drink|shake|water|energy/.test(item)) return 'drink';
  if (shop === 'gym') return 'fit';
  if (shop === 'salon') return 'care';
  if (!shop || /^(grocery|convenience|books|apparel|sports|electronics|general)$/.test(shop)) return FOOD.test(name) ? 'food' : 'shop';
  return 'food';
}

export const LOOK: Record<Kind, { label: string; glyph: string; color: string }> = {
  job: { label: 'Earnings', glyph: 'briefcase', color: 'indigo' },
  find: { label: 'Exploring', glyph: 'gem', color: 'teal' },
  stunt: { label: 'Stunts', glyph: 'flame', color: 'orange' },
  bonus: { label: 'Bonus', glyph: 'gift', color: 'purple' },
  sale: { label: 'Sale', glyph: 'cash', color: 'green' },
  food: { label: 'Food', glyph: 'food', color: 'orange' },
  drink: { label: 'Drinks', glyph: 'cup', color: 'brown' },
  shop: { label: 'Shopping', glyph: 'bag', color: 'pink' },
  care: { label: 'Health & care', glyph: 'cross', color: 'red' },
  fit: { label: 'Fitness', glyph: 'dumbbell', color: 'green' },
  ride: { label: 'Rides', glyph: 'car', color: 'blue' },
  car: { label: 'Auto', glyph: 'wrench', color: 'gray' },
  fine: { label: 'Fines', glyph: 'shield', color: 'red' },
  gear: { label: 'Upgrades', glyph: 'sparkle', color: 'purple' },
  other: { label: 'Other', glyph: 'cash', color: 'gray' },
};

export function glyphOf(e: Entry): string {
  const k = kindOf(e);
  if (k === 'ride' && /scooter/i.test(e.why)) return 'scooter';
  if (k === 'ride' && /veo|bike/i.test(e.why)) return 'bike';
  if (k === 'find' && /^discovery/i.test(e.why)) return 'compass';
  if (k === 'bonus' && /^Level/.test(e.why)) return 'trophy';
  return LOOK[k].glyph;
}


const CENTS = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format;
export function cash(cents: number) {
  const c = Math.abs(Math.round(cents));
  return `${cents < 0 ? '−' : ''}$${c % 100 ? CENTS(c / 100) : grouped(c / 100)}`;
}
export const signed = (cents: number) => `${cents > 0 ? '+' : ''}${cash(cents)}`;
export const titleOf = (e: Entry) => e.why || (e.cents > 0 ? 'Payment received' : 'Payment');
export const clockOf = (e: Entry) => clock(e.minute / 60);

export function ago(at: number, now: number) {
  const m = Math.floor(Math.max(0, now - at) / 60);
  return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} hr ago`;
}

export function detailOf(e: Entry, now: number) {
  return [ago(e.at, now), e.count > 1 ? `${e.count} payments` : e.bonus ? 'Incl. bonus' : ''].filter(Boolean).join(' · ');
}

export type Filter = 'all' | 'in' | 'out';
export const filtered = (list: readonly Entry[], f: Filter) => (f === 'all' ? list : list.filter((e) => (f === 'in' ? e.cents > 0 : e.cents < 0)));

export function totals(flags: Record<string, unknown> | undefined) {
  const n = (k: string) => Math.max(0, Number(flags?.[`hud.${k}`]) || 0);
  const earned = n('earned'), spent = n('spent');
  return { earned, spent, text: { earned: money(earned), spent: money(spent) } };
}

export const fit = (s: string) => (s.length <= 6 ? 'l' : s.length <= 8 ? 'm' : s.length <= 10 ? 's' : 'xs');

export function factsOf(e: Entry): [string, string][] {
  const out: [string, string][] = [];
  if (e.count > 1) out.push(['Payments', String(e.count)]);
  if (e.bonus) out.push(['Base pay', cash(e.cents - e.bonus)], ['Bonuses', cash(e.bonus)]);
  return out;
}
