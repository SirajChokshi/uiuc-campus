import type { Business } from '../../../core/data.ts';
import type { Look } from './look.ts';

const BASE: Look = {
  brand: 'Fuel', fascia: 0x2f5d8a, stripe: 0xe8e8e4, stripeAt: 'bottom', underside: 0xe4e4e0,
  column: 0xe6e5e0, columnBase: 0x8a5a48, baseKind: 'none',
  body: 0xe6e6e2, lower: 0x4a4e53, header: 0x2f5d8a, accent: 0x24262a,
  guard: 0xd9a91c, guardKind: 'hoop', bin: 0x3a3d42, curb: 0xc9c5bc, digits: 0xff3a24, air: 0x1f5fae,
};

const paint = (brand: string, fascia: number, stripe: number, more: Partial<Look> = {}): Look =>
  ({ ...BASE, brand, fascia, stripe, header: fascia, ...more });

const BRANDS: [RegExp, Look][] = [
  [/circle ?k/i, paint('Circle K', 0xd0202c, 0xf08220, { ring: 'K', pinline: 0xf0efea, body: 0xe8e6e0, lower: 0xc8202c, header: 0xf08220, accent: 0x1e2022, columnBase: 0x45464a, baseKind: 'metal' })],
  [/^shell\b/i, paint('Shell', 0xfbce07, 0xdd1d21, { lower: 0xdd1d21 })],
  [/^bp\b/i, paint('BP', 0x009a44, 0xfff200)],
  [/^mobil\b/i, paint('Mobil', 0xf0f0ee, 0x0066b3)],
  [/^exxon/i, paint('Exxon', 0xf0f0ee, 0xe31837, { header: 0xe31837 })],
  [/^marathon/i, paint('Marathon', 0x14479e, 0xee193a)],
  [/^casey/i, paint("Casey's", 0xce0e2d, 0xf5c400)],
  [/^speedway/i, paint('Speedway', 0xe31837, 0xf0f0ee)],
  [/^phillips 66/i, paint('Phillips 66', 0xd71920, 0xf0f0ee)],
];

export const knownBrand = (name: string | undefined) => !!name && BRANDS.some(([re]) => re.test(name));
export const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const parse = (s: unknown) => (typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s) ? parseInt(s.slice(1), 16) : undefined);

export function lookOf(name: string, b?: Business): Look {
  const hit = BRANDS.find(([re]) => re.test(name));
  if (hit) return { ...hit[1] };
  return paint(name || BASE.brand, parse(b?.sign?.background) ?? BASE.fascia, parse(b?.sign?.accent) ?? parse(b?.sign?.color) ?? BASE.stripe);
}
