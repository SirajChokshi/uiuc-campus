import { familyOf, type Brand } from '../gen/brands.ts';
import type { PRoom } from '../plan.ts';
import { shared } from './adopt-on.ts';
import type { Line } from './stock-goods.ts';

export interface Zone { sign: string; line: Line | 'keep' }
const Z = (sign: string, line: Line | 'keep'): Zone => ({ sign, line });

const BY_BRAND: Record<string, Zone[]> = {
  autozone: [Z('Parts', 'auto'), Z('Oil', 'oil'), Z('Tools', 'tools'), Z('Batteries', 'auto')],
  'do-it-best': [Z('Tools', 'tools'), Z('Paint', 'paint'), Z('Hardware', 'plumbing'), Z('Electrical', 'bulbs'), Z('Garden', 'garden'), Z('Household', 'household')],
  'dollar-general': [Z('Food', 'keep'), Z('Home', 'household'), Z('Health', 'care'), Z('School', 'stationery'), Z('Food', 'keep')],
  ebisu: [Z('Snacks', 'snacks'), Z('Candy', 'chocolate'), Z('Figures', 'games'), Z('Beauty', 'beauty')],
  'fresh-international-market': [Z('Noodles', 'noodles'), Z('Sauces', 'sauces'), Z('Snacks', 'bites'), Z('Rice & Tea', 'rice')],
  'u-haul': [Z('Moving', 'moving')], digiso: [Z('Beauty', 'beauty')], nuera: [Z('', 'herb')], sunnyside: [Z('', 'herb')],
  'fannie-may': [Z('', 'chocolate')], 'jb-hawks': [Z('', 'pipes'), Z('', 'tobacco')], 'pawn-king': [Z('', 'devices'), Z('', 'music'), Z('', 'tools')],
};
const BY_SHAPE: Partial<Record<Brand['p'], Zone[]>> = {
  pharmacy: [Z('Health', 'remedies'), Z('Beauty', 'beauty'), Z('Personal Care', 'care'), Z('Snacks', 'keep'), Z('Household', 'household'), Z('Cards', 'stationery')],
  bigbox: [Z('Grocery', 'keep'), Z('Home', 'household'), Z('Beauty', 'care'), Z('Dorm', 'stationery'), Z('Electronics', 'devices'), Z('Health', 'remedies'), Z('Home', 'homeware')],
  apparel: [Z('', 'cloth')], tech: [Z('', 'devices')],
};

export function zonesOf(b: Brand): Zone[] {
  if (b.p === 'pharmacy' && !b.has.has('coolers')) return [Z('Pharmacy', 'remedies')];
  return BY_BRAND[b.id] ?? BY_SHAPE[b.p] ?? [];
}
export const lineAt = (b: Brand, i: number): Line => {
  const z = zonesOf(b), l = z.length ? z[Math.abs(i) % z.length].line : 'snacks';
  return l === 'keep' ? 'snacks' : l;
};

export type Dept = 'produce' | 'dairy' | 'meat' | 'drinks' | 'bakery' | 'deli' | 'floral' | 'pharmacy';
const DEPTS: [Dept, RegExp, string][] = [
  ['produce', /produce|fruit|vegetable/, 'Produce'], ['dairy', /dairy|frozen|freezer/, 'Dairy & Frozen'], ['meat', /\bmeats?\b|seafood|butcher/, 'Meat & Seafood'],
  ['drinks', /\bbeer\b|\bwine\b|liquor/, 'Beer & Wine'], ['bakery', /bakery|baked/, 'Bakery'], ['deli', /\bdeli\b|prepared food/, 'Deli'],
  ['floral', /floral|flowers/, 'Floral'], ['pharmacy', /pharmac/, 'Pharmacy'],
];
export function deptOf(b: Brand, r: PRoom): { dept: Dept; sign: string } | undefined {
  if (familyOf(b) !== 'shop' || !/grocery|bigbox|pharmacy/.test(b.p)) return undefined;
  const name = String(r.src.name ?? ''), low = name.toLowerCase();
  for (const [dept, re, sign] of DEPTS) {
    if (!re.test(low)) continue;
    if (dept === 'pharmacy' && !/pharmacy_counter|counter/.test(`${r.src.kind} ${low}`) && b.p === 'pharmacy' && r.area > 200) return undefined;
    if (dept !== 'pharmacy' && b.p === 'pharmacy') return undefined;
    const own = name.replace(/\s*(department|dept\.?|section|aisles?|counter)$/i, '').replace(/ and /i, ' & ').trim();
    return { dept, sign: dept === 'pharmacy' || own.length > 16 || !own ? sign : own.replace(/\b\w/g, (c) => c.toUpperCase()) };
  }
  return undefined;
}

export function signed(b: Brand, r: PRoom): Brand {
  if (!shared('stock')) return b;
  const d = deptOf(b, r);
  if (d) return { ...b, signs: [d.sign] };
  if (b.id === 'autozone' || b.id === 'do-it-best') return { ...b, signs: zonesOf(b).map((z) => z.sign) };
  return b;
}

export interface Market { zones: Zone[]; c: number; sacks: Line }
const MARKETS: [RegExp, Market][] = [
  [/indian|south asian|pakistan|bombay|desi|halal|middle east|arab|african/, { c: 0x9a3e1e, sacks: 'lentils', zones: [Z('Spices', 'spices'), Z('Rice & Dal', 'lentils'), Z('', 'keep'), Z('Ghee & Oils', 'curries'), Z('Tea & Sweets', 'tea')] }],
  [/asian|chinese|korean|japan|vietnam|thai|filipino|oriental|far east/, { c: 0x9a2a24, sacks: 'rice', zones: [Z('Noodles', 'noodles'), Z('Sauces', 'sauces'), Z('', 'keep'), Z('Snacks', 'bites'), Z('Rice & Tea', 'rice')] }],
  [/latin|mexic|guatemal|tienda|hispanic|salvador|caribbean/, { c: 0x2e6a44, sacks: 'masa', zones: [Z('Masa & Beans', 'masa'), Z('Salsas', 'salsas'), Z('', 'keep'), Z('Dulces', 'dulces')] }],
  [/international|world|ethnic|import/, { c: 0x2a4e6e, sacks: 'rice', zones: [Z('Noodles', 'noodles'), Z('Spices', 'spices'), Z('', 'keep'), Z('Sauces', 'sauces')] }],
];
export const marketOf = (text: string): Market | undefined => MARKETS.find(([re]) => re.test(text))?.[1];
