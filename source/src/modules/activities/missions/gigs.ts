import type { XZ } from '../../../core/data.ts';
import type { Appearance } from '../../characters/api.ts';
import { CATERERS, HOSTS, PICKY, REGULARS, RUSHED, STROLLERS, type DinerType } from './gigs/diners.ts';
import { STORIES, TEMPERS, type RiderStory } from './gigs/riders.ts';
import { lapped } from './gigs/deck.ts';
import { grade, medalFor, medalName, PREMIUM_LEVEL, PRO_LEVEL, STREAK_LEVEL } from './career.ts';

const pick = <T>(a: readonly T[], rng: () => number): T => a[Math.floor(rng() * a.length)];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export type OrderKind = 'classic' | 'rush' | 'rounds' | 'delicate' | 'detour' | 'meetup' | 'catering' | 'crawl';
export interface OrderFormat {
  kind: OrderKind; title: string; drops: number; near: number; far: number;
  clock: number; pay: number; tips: number;
  brief?: string;
}
const FORMATS: Record<OrderKind, OrderFormat> = {
  classic: { kind: 'classic', title: 'Food delivery run', drops: 2, near: 110, far: 220, clock: 1, pay: 1, tips: 1 },
  rush: { kind: 'rush', title: 'Rush order', drops: 1, near: 170, far: 280, clock: 0.85, pay: 1.1, tips: 1.6, brief: 'Rush order! One hungry customer across campus. Speed is everything.' },
  rounds: { kind: 'rounds', title: 'Triple order', drops: 3, near: 80, far: 180, clock: 1.05, pay: 1, tips: 1.1, brief: 'Three orders came in at once. Keep them moving for a streak bonus.' },
  delicate: { kind: 'delicate', title: 'Handle with care', drops: 1, near: 100, far: 170, clock: 1.2, pay: 1.3, tips: 1.6 },
  detour: { kind: 'detour', title: 'Special request', drops: 1, near: 150, far: 230, clock: 1.05, pay: 1.15, tips: 1.4 },
  meetup: { kind: 'meetup', title: 'Lunch on the move', drops: 1, near: 130, far: 210, clock: 1.05, pay: 1.15, tips: 1.4, brief: 'Your customer is out on a walk. Catch up with them and hand the order over.' },
  crawl: { kind: 'crawl', title: 'Dinner crawl', drops: 4, near: 70, far: 150, clock: 1, pay: 1.3, tips: 1.3, brief: 'Dinner crawl across the whole block. Four hungry stops, one bag. Don’t slow down.' },
  catering: { kind: 'catering', title: 'Catering order', drops: 2, near: 130, far: 220, clock: 1, pay: 1.6, tips: 1.5, brief: 'A catering order for two offices. They’re counting on you.' },
};
const ROTATION: OrderKind[] = ['rush', 'meetup', 'rounds', 'delicate', 'detour', 'classic'];

export function orderFormat(n: number, level: number, rng?: () => number): OrderFormat {
  if (n <= 0) return { ...FORMATS.classic, far: 200 };
  const opened: OrderKind[] = [...(level >= PREMIUM_LEVEL ? ['catering' as const] : []), ...(level >= PRO_LEVEL ? ['crawl' as const] : [])];
  if (opened.length && n >= 3 && n % 3 === 0) return FORMATS[opened[(n / 3) % opened.length]];
  return FORMATS[n <= ROTATION.length ? ROTATION[n - 1] : lapped([...ROTATION.slice(0, -1), ...opened], n - ROTATION.length - 1)];
}

export function delicateOrder(shop: string | undefined) {
  switch (shop) {
    case 'bakery': return { what: 'a three-tier birthday cake', gauge: 'Cake', hit: 'The frosting shifted!' };
    case 'pizza': return { what: 'a tower of six pizzas', gauge: 'Stack', hit: 'Careful, the stack wobbled!' };
    case 'fresh': case 'mediterranean': case 'coffee': case 'tea': case 'dessert': return { what: 'four smoothies with no lids', gauge: 'Smoothies', hit: 'You spilled some!' };
    case 'chicken': case 'fast': case 'sandwich': case 'burrito': case 'bbq': return { what: 'a tray of milkshakes', gauge: 'Shakes', hit: 'Shake all over the tray!' };
    case 'asian': return { what: 'twenty soup dumplings', gauge: 'Dumplings', hit: 'A dumpling burst!' };
    case 'noodles': return { what: 'a bowl of ramen filled to the brim', gauge: 'Ramen', hit: 'Broth over the side!' };
    default: return { what: 'a big pot of soup', gauge: 'Soup', hit: 'Hot soup sloshed over!' };
  }
}

export const OFFICES = /^(academic|university|office|research)/;

 
export interface Contract {
  who: string;
  tag: string;
  gauge: string; careGauge?: string;
  par: number; limit: number;
  hurry: number;
  tender: number;
  tip: number;
  cap?: number;
  thrill?: number;
  favor?: { at: XZ; text: string; thanks: string; extra: number };
  praise: string; okay: string; grumble: string;
  ouch?: string; late?: string; slow?: string;
  ride?: boolean;
  roam?: XZ;
  hint?: string;
  chat?: string;
  soul?: Soul;
}

export interface Soul {
  rider?: RiderKind; tale?: RiderStory; diner?: DinerType;
  tricks?: boolean;
  jog?: boolean;
}

interface Diner { tag: string; hurry: number; thanks: [string, string, string]; titles: string[] }
const DINERS: Diner[] = REGULARS.map((c) => ({ tag: c.tag, hurry: c.hurry ?? 0.85, titles: [c.who], thanks: c.bye }));

const base = (par: number, limit: number, tip: number) => ({ par, limit, tip, tender: 1 });

export function diner(f: OrderFormat, par: number, limit: number, worth: number, shop: string | undefined, rng: () => number): Contract {
  const tip = Math.round(worth * 0.45 * f.tips), b = base(par, limit, tip);
  const late = 'Your order is getting cold';
  const solo = (list: DinerType[], more: Partial<Contract> & { hurry: number }): Contract => {
    const c = pick(list, rng);
    return { ...b, who: c.who, tag: c.tag, gauge: 'Freshness', late, praise: c.bye[0], okay: c.bye[1], grumble: c.bye[2], ...more };
  };
  switch (f.kind) {
    case 'rush': return solo(RUSHED, { tag: 'Rush order', hurry: 1, hint: 'Sprint early. Speed is all that counts' });
    case 'delicate': {
      const o = delicateOrder(shop);
      return solo(HOSTS, { tag: 'Handle with care', gauge: 'Time', careGauge: o.gauge, hurry: 0.25, tender: 2, ouch: o.hit, late: undefined, hint: 'Jog steadily and skip the sprinting' });
    }
    case 'catering': return solo(CATERERS, { tag: 'Catering', careGauge: 'Condition', hurry: 0.65, tender: 1.4, ouch: 'That jostled the trays' });
    case 'detour': return solo(PICKY, { tag: 'Special request', hurry: 0.9 });
    case 'meetup': return solo(STROLLERS, { tag: 'On the move', hurry: 0.9, hint: 'Follow the moving marker and catch up' });
    case 'crawl': { const c = pick(DINERS, rng); return { ...b, who: pick(c.titles, rng), tag: c.tag, gauge: 'Freshness', hurry: 0.9, late, hint: 'Keep a streak going for bigger tips', praise: c.thanks[0], okay: c.thanks[1], grumble: c.thanks[2] }; }
    case 'classic': case 'rounds': {
      const c = pick(DINERS, rng);
      return { ...b, who: pick(c.titles, rng), tag: c.tag, gauge: 'Freshness', hurry: c.hurry, late, praise: c.thanks[0], okay: c.thanks[1], grumble: c.thanks[2] };
    }
    default: { const never: never = f.kind; return never; }
  }
}

export const classicOrder = () => FORMATS.classic;
export const rushOrder = () => FORMATS.rush;

export type RiderKind = 'regular' | 'hurry' | 'gentle' | 'errand' | 'thrill' | 'vip' | 'star';
interface Persona {
  tag: string; hurry: number; tender: number; tips: number; cap?: number; thrill?: number; careGauge: string; gauge: string;
  look?: Partial<Appearance>; hint?: string;
}
const PERSONAS: Record<RiderKind, Persona> = {
  regular: { tag: 'Easygoing', hurry: 0.55, tender: 1, tips: 1, gauge: 'Pace', careGauge: 'Comfort' },
  hurry: { hint: 'Speed matters most. Tricks earn extra', tag: 'Running late', hurry: 0.9, tender: 0.6, tips: 1.35, gauge: 'Pace', careGauge: 'Comfort' },
  gentle: { hint: 'Drive smoothly and stay under about 40 mph', tag: 'Nervous rider', hurry: 0.25, tender: 1.8, tips: 1.3, cap: 19, gauge: 'Pace', careGauge: 'Nerves', look: { outfit: 'casual', backpack: false } },
  errand: { tag: 'Quick errand', hurry: 0.6, tender: 1, tips: 1.15, gauge: 'Pace', careGauge: 'Comfort' },
  thrill: { hint: 'Stay over 30 mph. Drifts and near misses pay', tag: 'Thrill seeker', hurry: 0.8, tender: 0.5, tips: 1.3, thrill: 13, gauge: 'Thrill', careGauge: 'Vehicle', look: { outfit: 'athlete', backpack: false } },
  vip: { hint: 'Expects a prompt and smooth ride', tag: 'Premium fare', hurry: 0.5, tender: 1.5, tips: 1.8, gauge: 'Schedule', careGauge: 'Comfort', look: { outfit: 'staff', shirt: '#13294b', backpack: false } },
  star: { tag: 'Star passenger', hurry: 0.6, tender: 1.4, tips: 2.4, gauge: 'Schedule', careGauge: 'Comfort', look: { outfit: 'casual', shirt: '#7a2fd0', pants: '#1b1b24', backpack: false },
    hint: 'Be quick and smooth for a big tip' },
};
const SHIFT_MIX: RiderKind[] = ['hurry', 'gentle', 'errand', 'thrill', 'regular'];
export const calmRider = (k: RiderKind) => k === 'gentle' || k === 'vip';

export function shiftRiders(n: number, level: number, rng: () => number): RiderKind[] {
  if (n <= 0) return ['regular', 'hurry', 'gentle'];
  const pool = [...SHIFT_MIX, ...(level >= PREMIUM_LEVEL ? ['vip' as const, 'vip' as const] : [])], out: RiderKind[] = [];
  if (level >= PREMIUM_LEVEL) out.push(level >= PRO_LEVEL && n % 2 ? 'star' : 'vip');
  while (out.length < 3) { const k = pick(pool, rng); if (!out.includes(k)) out.push(k); }
  return n % 2 ? out : out.reverse();
}

export function rider(kind: RiderKind, who: string, to: string, par: number, limit: number, fare: number, rng: () => number, favor?: XZ) {
  const p = PERSONAS[kind], t = TEMPERS[kind], fit = STORIES[kind].filter((q) => !q.fits || q.fits.test(to)), tale = pick(fit, rng);
  const c: Contract = { ...base(par, limit, Math.round(fare * 0.33 * p.tips)), who, tag: p.tag, gauge: p.gauge, careGauge: p.careGauge, hurry: p.hurry, tender: p.tender,
    cap: p.cap, thrill: p.thrill, ride: true, praise: tale.bye[0], okay: tale.bye[1], grumble: tale.bye[2], ouch: tale.ouch ?? pick(t.ouch, rng), late: pick(t.late, rng), slow: tale.slow ?? t.slow?.[0], hint: p.hint, chat: tale.chat[0],
    soul: { rider: kind, tale, tricks: kind === 'thrill' || kind === 'hurry' } };
  if (favor && tale.favor) c.favor = { at: favor, text: tale.favor[0], thanks: tale.favor[1], extra: Math.max(8, Math.round(c.tip * 0.7)) };
  return { contract: c, hello: tale.hello.replace('{to}', to), look: p.look };
}

export const sideOf = (a: XZ, b: XZ, side: number): XZ => {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  return [a[0] + dx * 0.5 - dz * 0.28 * side, a[1] + dz * 0.5 + dx * 0.28 * side];
};

export interface Service {
  t: number;
  care: number;
  fast: number; moving: number;
  favored: boolean;
  extra?: number;
}

export const fresh = (): Service => ({ t: 0, care: 1, fast: 0, moving: 0, favored: false });

export function pace(c: Contract, s: Service) {
  const speed = clamp01(1 - (s.t - c.par) / Math.max(5, (c.limit - c.par) * 1.05));
  if (!c.thrill) return speed;
  const thrill = s.moving < 4 ? 1 : clamp01((s.fast / s.moving) / 0.6);
  return 0.45 * speed + 0.55 * thrill;
}

export const quality = (c: Contract, s: Service) => c.hurry * pace(c, s) + (1 - c.hurry) * clamp01(s.care);

export const stars = (q: number) => Math.max(1, Math.min(5, Math.round(1 + q * 4)));
export const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
export const streakBonus = (streak: number, level: number) => Math.min(level >= STREAK_LEVEL ? 0.6 : 0.3, Math.max(0, streak - 1) * 0.1);

export interface Verdict { q: number; stars: number; tip: number; line: string; streak: number }

export function settle(c: Contract, s: Service, streak: number, level = 1): Verdict {
  const q = quality(c, s), n = stars(q), run = n >= 4 ? streak + 1 : 0;
  const share = q < 0.25 ? 0 : 0.15 + 0.85 * clamp01((q - 0.25) / 0.6);
  const tip = Math.round(c.tip * share * (1 + streakBonus(run, level)) + (s.favored && c.favor ? c.favor.extra : 0) + (s.extra ?? 0));
  return { q, stars: n, tip, line: !c.ride && c.tender > 1.5 && s.care < 0.5 ? c.grumble : n >= 5 ? c.praise : n >= 3 ? c.okay : c.grumble, streak: run };
}

export const jobScore = (rated: number[]) => (rated.length ? grade(rated.reduce((a, b) => a + b, 0) / rated.length, 3.5, 4.5) : undefined);

export const runScore = (rated: number[], solo?: number) => (rated.length === 1 && solo !== undefined ? grade(solo, 0.55, 0.8) : jobScore(rated));
export const paceText = (score: number) => `${medalName(medalFor(score))} pace`;

export const crashLoss = (c: Contract, force: number) => (force < 4 ? 0 : Math.min(0.35, (0.03 + (force - 4) * 0.02) * c.tender));

 
export const MOST_SHORTCUTS = 3;

export function dashPace(k: { par: number; slow: number }, t: number, gone: number) {
  const left = 1 - clamp01(gone);
  const eta = t + k.par * left - Math.min(2, t) * left, span = k.slow - k.par;
  return { score: grade(eta, k.slow, k.par), gauge: clamp01(0.62 + ((k.par - eta) / span) * 0.32 + 0.15 * left * clamp01(1 + (k.par - eta) / 2)) };
}
