import type { Area, Polygon, XZ } from '../../core/data.ts';
import { ringArea } from '../../core/geo.ts';
import { MORE_KINDS, moreShopKinds, moreSiteKinds } from './njobs/kinds.ts';
import { dist, grouped, labelPoint, partial, pretty, shortAddress, shortStreet, tokens, validPoly } from './util.ts';


export interface Address {
  text: string;
  num: string;
  dir: string;
  street: string[];
  type: string;
}

const DIRS = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']);
const TYPES = new Set(['st', 'ave', 'dr', 'rd', 'blvd', 'ct', 'pl', 'pkwy', 'ln', 'cir', 'ter', 'trl']);
const NUMBER = String.raw`\d+[a-z]?(?:\s+1\/2)?`;
const HEAD = new RegExp(String.raw`^(${NUMBER}(?:\s*(?:[;,&/-]|\band\b)\s*${NUMBER})*)\s+(.+)$`, 'i');
const UNIT = /[,\s]+(?:(?:apt|apartment|unit|suite|ste)\b|#).*$/i;

function split(rest: string) {
  const t = tokens(rest.replace(UNIT, '')).map((w) => (w === 'terrace' ? 'ter' : w === 'trail' ? 'trl' : w));
  const dir = t.length > 1 && DIRS.has(t[0]) ? t.shift()! : '';
  const type = t.length > 1 && TYPES.has(t[t.length - 1]) ? t.pop()! : '';
  return { dir, street: t, type };
}

function fromNumber(s: string) {
  let t = s.trim();
  if (t.includes('-')) t = t.replace(/^(\d+)-([a-z])\b/i, '$1$2');
  if (t.includes(',')) t = t.replace(/^[^,\d]+,\s*(?=\d)/, '');
  if (/\s\s|[^\S ]/.test(t)) t = t.replace(/\s+/g, ' ');
  t = shortAddress(t);
  return t.includes('.') ? t.replace(/\b(N|S|E|W|St|Ave|Dr|Rd|Blvd)\.(?=\s|$)/g, '$1') : t;
}
const JOIN = /\s*(?:[;,&]|\/(?!2(?:\s|$))|\band\b)\s*/i;
function cut(s: unknown) {
  if (typeof s !== 'string') return null;
  const a = fromNumber(s), m = HEAD.exec(a);
  return m && { nums: m[1], rest: shortStreet(m[2]) };
}

const JOINS = new RegExp(JOIN, 'gi');
const written = (c: { nums: string; rest: string }) => `${/^\d+$/.test(c.nums) ? c.nums : c.nums.replace(JOINS, ', ').replace(/\s*-\s*/g, '–')} ${c.rest}`;
export function addressText(s: unknown) {
  const c = cut(s);
  return c ? written(c) : typeof s === 'string' ? shortAddress(s) : '';
}

function parseAddress(s: unknown): Address[] {
  const c = cut(s);
  if (!c) return [];
  const text = written(c), parts = split(c.rest);
  if (!parts.street.length) return [];
  if (/^\d+$/.test(c.nums)) return [{ text, num: c.nums, ...parts }];
  return c.nums.toLowerCase().split(JOIN).flatMap((n) => n.split(/\s*-\s*/)).map((num) => ({ text, num, ...parts }));
}

const sameStreet = (a: Address, b: Address) => a.street.join(' ') === b.street.join(' ') && (!a.dir || !b.dir || a.dir === b.dir) && (!a.type || !b.type || a.type === b.type);
export const sameAddress = (a: Address, b: Address) => a.num === b.num && sameStreet(a, b);

export function addressesOf(...list: unknown[]) {
  const out: Address[] = [];
  for (const s of list) {
    const add = parseAddress(s).filter((a) => !out.some((o) => sameAddress(o, a)));
    out.push(...add);
  }
  return out;
}

export const addressList = (list: readonly Address[] | undefined) => [...new Set((list ?? []).map((a) => a.text))];

export interface AddressQuery { num: string; rest: string[] }

const QUERY = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:[;,&–-]|\/(?=\d{2}))\s*${NUMBER})*(?:[\s,]+(.*))?$`, 'i');

export function addressQuery(q: string): AddressQuery | null {
  const m = QUERY.exec(fromNumber(q));
  if (!m) return null;
  const rest = (m[2] ?? '').split(',')[0].split(/\s+(?:apt|apartment|unit|suite|ste)\b|\s#/i)[0];
  return { num: m[1].toLowerCase().replace(/\s+/, ' '), rest: tokens(rest) };
}

export function addressScore({ num, rest }: AddressQuery, a: Address) {
  const whole = a.num === num;
  if (!a.num.startsWith(num)) return 0;
  const near = !whole && /^([a-z]| )/.test(a.num.slice(num.length));
  let v = whole ? 90 : near ? 80 : 9;
  const fits = (w: string, t: string, last: boolean) => t === w || (last && (t.startsWith(w) || partial(w).includes(t)));
  let ws = rest;
  const [first] = ws;
  if (first && first !== a.street[0]) {
    const typing = ws.length === 1 && a.street[0].startsWith(first);
    if (!typing && DIRS.has(first)) {
      if (a.dir && a.dir !== first) return 0;
      if (a.dir) v += 2;
      ws = ws.slice(1);
    } else if (!typing && a.dir && partial(first).includes(a.dir)) ws = ws.slice(1);
  }
  let i = 0, exact = ws.length > 0;
  for (const [k, w] of ws.entries()) {
    const last = k === ws.length - 1;
    let at = i;
    while (at < a.street.length && !fits(w, a.street[at], last)) at++;
    if (at < a.street.length) { if (at > i || a.street[at] !== w) exact = false; i = at + 1; continue; }
    if (!k) return 0;
    if (TYPES.has(w) || (last && a.type && fits(w, a.type, true))) {
      if (a.type && !fits(w, a.type, last)) return 0;
      if (a.type) v += 2;
      if (ws.slice(k + 1).some((x) => !TOWN.test(x))) return 0;
      break;
    }
    if (i === a.street.length && /^(champaign|urbana)$/.test(w)) break;
    return 0;
  }
  return exact && i >= a.street.length ? v + 10 : v;
}
const TOWN = /^(champaign|urbana|il|illinois|\d{5}|usa?)$/;


export interface Lot { code: string; name: string; alias?: string; at: XZ; capacity: number; estimate: boolean; use: string; garage: boolean; shape: Polygon[] }

const USE: Record<string, string> = {
  metered: 'Metered', 'faculty/staff rental': 'Faculty & staff rental', 'department rental': 'Department rental',
  'faculty/staff/student rental': 'Faculty, staff & student rental', 'alternate rental': 'Alternate rental', shuttle: 'Shuttle',
};
const tag = (a: Area, k: string) => { const v = a.tags?.[k]; return typeof v === 'string' ? v.trim() : ''; };

export function lots(areas: readonly Area[] | undefined) {
  const out = new Map<string, Lot>();
  const parts = (areas ?? []).filter((a) => tag(a, 'lot') && validPoly(a)).map((a) => ({ a, size: Math.abs(ringArea(a.polygon[0])) })).sort((p, q) => q.size - p.size);
  for (const { a, size } of parts) {
    const raw = (a.name ?? '').trim(), code = tag(a, 'lot').toUpperCase(), key = lotKey(code);
    const n = Math.max(0, Math.round(Number(tag(a, 'capacity'))) || 0), guess = n > 0 && tag(a, 'inferred').split(',').includes('capacity');
    const use = tag(a, 'parking_use'), said = Object.hasOwn(USE, use) ? USE[use] : pretty(use), garage = tag(a, 'parking') === 'multi-storey';
    const same = out.get(key);
    if (same) { same.capacity += n; same.estimate ||= guess; same.use ||= said; same.garage ||= garage; same.shape.push(a.polygon); continue; }
    const bare = !raw || /^(lot\s*)?([a-z]{0,2}-?)?\d+[a-z]?(\s*(parking\s*)?lot)?$/i.test(raw);
    out.set(key, { code, name: bare ? `Lot ${code}` : raw.replace(/ lot$/i, ' Lot'), alias: raw || undefined, at: labelPoint(a.polygon), capacity: n, estimate: guess, use: said, garage, shape: [a.polygon] });
  }
  for (const a of areas ?? []) {
    const l = a.kind === 'parking' && a.name && !tag(a, 'lot') ? out.get(lotKey(a.name)) : undefined;
    if (l && validPoly(a) && dist(l.at, a.polygon[0][0]) < 600) { l.shape.push(a.polygon); l.garage ||= tag(a, 'parking') === 'multi-storey'; }
  }
  return [...out.values()];
}

export const lotSpaces = (l: Lot) => (l.capacity > 0 ? `${l.estimate ? 'About ' : ''}${grouped(l.capacity)} ${l.capacity === 1 ? 'space' : 'spaces'}` : '');

export const lotKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(^|[a-z])0+(?=\d)/, '$1');

export function lotQuery(q: string) {
  const ws = q.toLowerCase().split(/[\s-]+/).filter(Boolean), core = ws.filter((w) => !/^(parking|lot|garage)$/.test(w)), key = lotKey(core.join(''));
  return /^[a-z]{1,2}\d{1,3}[a-z]?$/.test(key) && core.length <= 2 ? key : '';
}

export function lotScore(key: string, code: string) {
  const k = lotKey(code);
  return k === key ? 100 : k.startsWith(key) ? 14 : 0;
}

export function garageRank(t: string[], id: string, near: number) {
  return id.startsWith('m:garage:') && /^((my|car|auto) )?garages?$/.test(t.join(' ')) ? near + (id === 'm:garage:mine' ? 1000 : 0) : null;
}

export const garageCode = (name: string) => (/^(?:parking (?:structure|garage|deck),? )?(?:lot )?([a-z]{1,2}-?\d{1,3}[a-z]?)(?: parking (?:structure|garage|deck))?$/i.exec(name)?.[1] ?? '').toUpperCase();


const singular = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && /[^su]s$/.test(w) ? w.slice(0, -1) : w);
const phrase = (t: string[]) => t.map(singular).join(' ');

const KINDS = new Map<string, string>();
const kind = (k: string, ...more: string[]) => { for (const w of [k, ...more]) KINDS.set(phrase(tokens(w)), k); };
kind('bus stop', 'bus', 'transit', 'mtd', 'bus station');
kind('home', 'my home');
kind('race', 'racing');
for (const k of ['food', 'coffee', 'restaurant', 'bar', 'bank', 'atm', 'grocery', 'pharmacy', 'gas', 'hotel', 'gym', 'dentist', 'hospital', 'liquor', 'tea', 'pizza',
  'burger', 'taco', 'sushi', 'ramen', 'asian', 'chinese', 'mexican', 'indian', 'breakfast', 'boba', 'library', 'museum', 'stadium', 'dorm', 'car wash']) kind(k);
kind('food', 'eat');
kind('coffee', 'cafe', 'coffee shop');
kind('bar', 'pub');
kind('grocery', 'grocery store', 'supermarket');
kind('pharmacy', 'drugstore');
kind('gas', 'gas station', 'petrol station', 'fuel', 'gasoline');
kind('gym', 'fitness');
kind('liquor', 'liquor store');
kind('boba', 'bubble', 'bubble tea');
kind('dorm', 'residence hall');
for (const [k, ...more] of MORE_KINDS) kind(k, ...more);

export const askedKind = (t: string[]) => KINDS.get(phrase(t)) ?? '';

const MENU = new Set('tea pizza burger taco sushi ramen asian chinese mexican indian breakfast boba'.split(' ').map(singular));
export const onMenu = (k: string) => MENU.has(k);
export const hasWord = (words: string[], k: string) => words.some((w) => w === k || singular(w) === k);

const SHOP: Record<string, string[]> = {
  restaurant: ['food', 'restaurant'], fast_food: ['food', 'restaurant'], dining: ['food'], cafe: ['food', 'coffee'], campus_dining: ['food'], dessert: ['food'], bar: ['bar'],
  grocery: ['grocery'], pharmacy: ['pharmacy'], hotel: ['hotel'], fitness: ['gym'], liquor: ['liquor'],
};
const TRADE: [RegExp, string[]][] = [
  [/\b(gas|fuel|filling|petrol) station/i, ['gas']], [/\batm\b/i, ['atm']], [/\b(grocery|groceries|supermarket)\b/i, ['grocery']], [/pharmac|drugstore/i, ['pharmacy']],
  [/\b(dentist|dental)\b/i, ['dentist']], [/^(?!.*(?:animal|pet |veterinar)).*\bhospital\b/i, ['hospital']], [/boba|bubble tea/i, ['boba']], [/car wash/i, ['car wash']],
];

export function shopKinds(cat: string, trade: string, name: string) {
  const out = new Set(Object.hasOwn(SHOP, cat) ? SHOP[cat] : []);
  if (cat === 'bank' && (!trade || /bank|credit union|atm/i.test(trade))) { out.add('bank'); out.add('atm'); }
  for (const [re, ks] of TRADE) if (re.test(trade) || re.test(name)) for (const k of ks) out.add(k);
  if (Object.hasOwn(SHOP, cat)) out.delete('hospital');
  return moreShopKinds(out, cat, trade, name);
}

export function siteKinds(kind: string, name: string) {
  const out = new Set<string>();
  if (/^(library|stadium|dorm|hospital|hotel)$/.test(kind) && !(kind === 'hospital' && /veterinar|animal/i.test(name))) out.add(kind);
  if (/\bstadium$/i.test(name)) out.add('stadium');
  if (/\bmuseum\b/i.test(name) || kind === 'museum') out.add('museum');
  if (kind === 'dining') out.add('food');
  return moreSiteKinds(out, kind, name);
}

export const byFame = (k: string) => k === 'stadium' || k === 'museum' || k === 'hospital';
