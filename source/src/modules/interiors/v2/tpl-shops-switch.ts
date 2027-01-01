import type { Row } from './tpl-shops-table.ts';

export type ShopGroup = 'salons' | 'barbers' | 'nails' | 'spas' | 'tattoos' | 'groceries' | 'fashion' | 'hobbies' | 'valuables' | 'homeware' | 'gifts' | 'supply' | 'cafes' | 'restaurants' | 'bars';

export const SWITCHES: Record<ShopGroup, boolean> = {
  salons: true,
  barbers: true,
  nails: true,
  spas: true,
  tattoos: true,
  groceries: true,
  fashion: true,
  hobbies: true,
  valuables: true,
  homeware: true,
  gifts: true,
  supply: true,
  cafes: true,
  restaurants: true,
  bars: true,
};

export const EXCEPT = new Set<string>();

export const KINDS_OFF = new Set<string>();

const OF: Partial<Record<ShopGroup, string[]>> = {
  salons: ['hair salon', 'salon and spa'], barbers: ['barbershop'], nails: ['nail salon'], spas: ['spa'], tattoos: ['tattoo studio'],
  groceries: ['butcher', 'liquor store', 'convenience store', 'refillery', 'coffee and tea merchant', 'specialty food', 'international grocery', 'grocery', 'pharmacy'],
  fashion: ['thrift store', 'hat shop', 'clothing store'],
  hobbies: ['skate shop', 'bike shop', 'fitness store', 'campus bookstore', 'comic shop', 'bookstore', 'record store', 'music store', 'video game store', 'game store', 'electronics store'],
  valuables: ['pawn shop', 'coin dealer', 'optician', 'jeweler', 'tobacconist', 'smoke shop'],
  homeware: ['mattress store', 'salvage', 'antique shop', 'furniture store', 'rug store', 'window treatments', 'interiors showroom', 'lighting showroom', 'glazing showroom'],
  gifts: ['florist', 'plant shop', 'yarn and crafts', 'art supply', 'metaphysical', 'beauty supply', 'candle shop', 'bazaar', 'gift shop', 'pet shop'],
  supply: ['paint store', 'appliance store', 'print shop', 'photo studio', 'locksmith', 'electrical supply', 'medical supply', 'hardware and supply', 'general store'],
};
const LISTED = new Map(Object.entries(OF).flatMap(([g, l]) => l.map((t) => [t, g as ShopGroup] as const)));

export function groupOf(row: Row): ShopGroup | undefined {
  return row.trade === 'drink' ? 'bars' : row.trade === 'food' ? (row.serve === 'host' ? 'restaurants' : 'cafes') : LISTED.get(row.type);
}

export function enabled(kind: string, row: Row): boolean {
  const g = groupOf(row);
  return (!g || SWITCHES[g]) && !KINDS_OFF.has(kind) && !EXCEPT.has(row.type) && !EXCEPT.has(row.type.replace(/ counter$/, ''));
}
