import { fillPronouns, isGender, restorePersona, roleGender } from '../../characters/api.ts';
import type { DriverProfile, Earnings, Receipt, RideTier } from '../cabby-core/api.ts';
import { isTeam, RIDER, roleAt } from '../cabby-core/gender.ts';
import { addEarnings, noEarnings, type Ledger, type Store } from '../cabby-core/parts.ts';
import { absent, add, ALL, count, fit, hour, hundredths, ident, isNum, isObj, list, ONE, own, parse, text, whole, writer } from './clean.ts';
import { legacyOf } from './legacy.ts';
import { allowed, calm, calmLines } from '../peaceful-cabby/index.ts';

export const KEY = 'cabby.save';
export const WINDOW = 30;
export const HISTORY = 20;
export const PRIOR = 5, PRIOR_RATING = 4.8;
const SEEDED = 10, BADGES = 4, BADGE = 32, KINDS = 24, UNRATED = 4;
const TIERS: readonly RideTier[] = ['standard', 'comfort', 'xl', 'premier'];
const SUMS = ['total', 'fares', 'tips', 'bonus', 'rides', 'metres', 'seconds'] as const;

interface Book {
  life: Earnings;
  legacy: number;
  prior: number;
  stars: number[];
  offers: string;
  streak: number;
  car: number;
  history: Receipt[];
  praise: Map<string, number>;
}

const starsOf = (v: unknown) => (isNum(v) ? Math.round(Math.min(5, Math.max(1, v)) * 10) / 10 : UNRATED);
const seedOf = (v: unknown) => (!isNum(v) ? 0 : Number.isSafeInteger(v) ? v + 0 : Math.abs(Math.trunc(v)) % 4294967296);
const carOf = (v: unknown) => (isNum(v) && Number.isSafeInteger(v) && v > 0 ? v : 0);

function badgesOf(v: unknown): string[] {
  const out: string[] = [];
  for (const b of list(v, 16)) {
    const s = text(b, BADGE);
    if (s && !out.includes(s)) out.push(s);
    if (out.length === BADGES) break;
  }
  return out;
}

const oldRole = (from: string, to: string) => [roleAt(from), roleAt(to)].find((k) => roleGender(k) && !isTeam(k)) ?? RIDER;

function clean(r: Partial<Record<keyof Receipt, unknown>>): Receipt {
  const fare = whole(r.fare), tip = whole(r.tip), bonus = whole(r.bonus);
  const rider = text(r.rider, 40), seed = seedOf(r.seed), from = text(r.from, 72), to = text(r.to, 72);
  const role = text(r.role, 72) || oldRole(from, to), who = restorePersona({ gender: r.gender, role, name: rider || null, seed });
  return {
    id: ident(r.id, 100), rider: rider && text(who.name, 40), gender: who.gender, role, seed, tier: TIERS.includes(r.tier as RideTier) ? r.tier as RideTier : 'standard',
    from, to, metres: whole(r.metres), seconds: whole(r.seconds),
    fare, tip, bonus, total: isNum(r.total) && r.total >= 0 ? whole(r.total, 3 * ONE) : fare + tip + bonus,
    stars: starsOf(r.stars), review: text(fillPronouns(text(r.review, 140), who.gender), 140), badges: badgesOf(r.badges), hour: hour(r.hour),
  };
}

const pack = (r: Receipt) => [r.id, r.rider, r.seed, TIERS.indexOf(r.tier), r.from, r.to, r.metres, r.seconds, r.fare, r.tip, r.bonus, r.total, r.stars, r.review, r.hour, r.badges, r.gender, r.role];
const unpack = (a: unknown[]): Receipt => {
  const [id, rider, seed, tier, from, to, metres, seconds, fare, tip, bonus, total, stars, review, h, badges, gender, role] = a;
  return clean({ id, rider, seed, tier: isNum(tier) ? TIERS[tier] : undefined, from, to, metres, seconds, fare, tip, bonus, total, stars, review, hour: h, badges, gender, role });
};
const copy = (r: Receipt): Receipt => ({ ...r, badges: [...r.badges] });

const blank = (): Book => ({ life: noEarnings(), legacy: 0, prior: PRIOR_RATING, stars: [], offers: '', streak: 0, car: 0, history: [], praise: new Map() });

function migrate(store: Store): Book {
  const b = blank(), { rides, rating } = legacyOf(store);
  if (rides) {
    b.legacy = b.life.rides = rides;
    b.prior = rating;
    b.stars = Array<number>(Math.min(SEEDED, rides)).fill(rating);
  }
  return b;
}

function load(o: Record<string, unknown>): Book {
  const b = blank(), sums = list(own(o, 'l'), SUMS.length);
  SUMS.forEach((k, i) => { b.life[k] = whole(sums[i], ALL); });
  b.history = list(own(o, 'h'), HISTORY).filter((a): a is unknown[] => Array.isArray(a) && a.length >= 15).map(unpack);
  b.legacy = whole(own(o, 'g'), ALL);
  b.life.rides = Math.min(ALL, Math.max(b.life.rides, b.legacy + b.history.length));
  const p = own(o, 'p'), s = own(o, 'r'), offers = own(o, 'o');
  if (isNum(p)) b.prior = starsOf(p);
  b.stars = (Array.isArray(s) ? s.slice(-WINDOW) : []).filter(isNum).map(starsOf);
  if (!b.stars.length) b.stars = b.history.map((r) => r.stars).reverse();
  b.offers = typeof offers === 'string' ? offers.slice(-WINDOW).replace(/[^01]/g, '') : '';
  b.streak = Math.min(whole(own(o, 's'), ALL), b.life.rides - b.legacy);
  b.car = carOf(own(o, 'c'));
  for (const e of list(own(o, 'k'), KINDS)) {
    const [name, n] = list(e, 2), k = text(name, BADGE), c = whole(n, ALL);
    if (k && c && !b.praise.has(k)) b.praise.set(k, c);
  }
  return b;
}

function encode(b: Book): string {
  return fit(b.history, () => ({
    v: 1, l: SUMS.map((k) => b.life[k]), g: b.legacy || undefined, p: b.prior !== PRIOR_RATING ? b.prior : undefined,
    r: b.stars, o: b.offers, s: b.streak, c: b.car, k: [...b.praise], h: b.history.map(pack),
  }));
}

function ratingOf(b: Book): number {
  if (!b.life.rides) return 5;
  const n = b.stars.length, w = Math.min(PRIOR, WINDOW - n);
  return hundredths((b.stars.reduce((a, s) => a + s, 0) + w * b.prior) / (n + w));
}

function acceptanceOf(b: Book): number {
  if (!b.offers) return 1;
  let yes = 0;
  for (const c of b.offers) if (c === '1') yes++;
  return yes / b.offers.length;
}

function praise(m: Map<string, number>, name: string) {
  const n = m.get(name);
  if (n === undefined && m.size >= KINDS) {
    let low = '', least = Infinity;
    for (const [k, c] of m) if (c < least) { low = k; least = c; }
    m.delete(low);
  }
  m.set(name, add(n ?? 0, 1));
}

export function createLedger(store: Store): Ledger {
  const raw = store.get(KEY), write = writer(store, KEY, raw);
  const o = parse(raw) ?? {}, b = absent(raw) ? migrate(store) : load(o);
  const save = () => write(encode(b));
  if (absent(raw)) save();
  else if (list(own(o, 'h'), HISTORY).some((a) => Array.isArray(a) && a.length >= 15 && !isGender(a[16]))) save();

  let rating = ratingOf(b), acceptance = acceptanceOf(b), ranked: DriverProfile['compliments'] | undefined;
  const owns = (gear: string) => typeof gear === 'string' && count(store, `gear.${gear}`) > 0;
  const compliments = () => (ranked ??= [...b.praise].map(([name, n]) => ({ name, count: n })).sort((x, y) => y.count - x.count));

  return {
    profile: (tiers, status) => ({
      rating, acceptance, streak: b.streak, status: status(rating, b.life.rides), tiers, lifetime: { ...b.life }, legacy: b.legacy,
      history: b.history.map((h) => ({ ...copy(h), review: calm(h.review, 'Good ride.'), badges: calmLines(h.badges) })), compliments: compliments().filter((c) => allowed(c.name)).map((c) => ({ ...c })),
    }),
    standing: (level, payBonus, tipsPerk) => ({ level, payBonus, rating, rides: b.life.rides, streak: b.streak, owns, tipsPerk }),
    offered(accepted) {
      b.offers = (b.offers + (accepted ? '1' : '0')).slice(-WINDOW);
      acceptance = acceptanceOf(b);
      save();
    },
    record(r) {
      if (!isObj(r)) return;
      const c = clean(r);
      addEarnings(b.life, c);
      for (const k of SUMS) b.life[k] = Math.min(ALL, b.life[k]);
      b.stars.push(c.stars);
      if (b.stars.length > WINDOW) b.stars.shift();
      b.streak = c.stars >= 4 ? add(b.streak, 1) : 0;
      b.history.unshift(c);
      if (b.history.length > HISTORY) b.history.length = HISTORY;
      for (const name of c.badges) praise(b.praise, name);
      ranked = undefined;
      rating = ratingOf(b);
      save();
    },
    cancelled() {
      if (!b.streak) return;
      b.streak = 0;
      save();
    },
    get car() { return b.car; },
    setCar(id) {
      if (!isNum(id) || !Number.isSafeInteger(id)) return;
      b.car = carOf(id);
      save();
    },
  };
}
