import { itemRect, type Item } from '../furnish.ts';
import { edgeDist, inPoly, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { beside } from '../variety/floor.ts';
import { isScreen, isSeat } from './homes-mend.ts';
import { isCook, isIsland, named } from './rule-living-floor.ts';

export type Fault = 'seats' | 'laundry' | 'repeat';
type Shape = Pick<PRoom, 'poly' | 'area'>;

const gap = (a: Rect, b: Rect) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
export const between = (a: Item, b: Item) => gap(itemRect(a), itemRect(b));
export const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const isFocus = (i: Item) => isScreen(i) || i.kind === 'fireplace';
export const isTable = (i: Item) => i.y < 0.3 && /^(table|cafe_table|round_table|high_table)$/.test(i.kind);
export const isWasher = (i: Item) => i.y < 0.3 && (i.kind === 'washer' || (/(^|[_ ])(washer|dryer)/.test(named(i)) && !/dish/.test(named(i))));
export const isBasket = (i: Item) => /laundry_basket/.test(named(i));
export const isKitchen = (i: Item) => isCook(i) || isIsland(i);
const isLiving = (i: Item) => isSeat(i) || isFocus(i) || isTable(i) || i.kind === 'coffee_table';

export const chairsAt = (t: Item, items: Item[]) => items.filter((c) => (c.kind === 'chair' || c.kind === 'stool') && c.y < 0.3 && between(c, t) < 0.6 && !items.some((d) => d.kind === 'desk' && between(c, d) < between(c, t)));

function sees(r: Shape, a: { x: number; z: number }, b: { x: number; z: number }) {
  const n = Math.ceil(apart(a, b) / 0.4);
  for (let k = 1; k < n; k++) if (!inPoly(r.poly, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) return false;
  return true;
}

export function exposed(r: Shape, w: Item, items: Item[]) {
  if (!isWasher(w)) return false;
  const big = r.area >= 60;
  if (!inPoly(r.poly, ...beside(w, 0, big ? 3 : 2.2))) return false;
  return items.some((i) => isLiving(i) && between(w, i) < (big ? 3 : 2.2) && sees(r, w, i));
}

export function spareTables(r: Shape, items: Item[]): Item[][] {
  const tables = items.filter(isTable);
  if (tables.length < 2) return [];
  const cook = items.filter(isKitchen);
  const cost = (t: Item) => {
    const air = Math.min(1.5, edgeDist(r.poly, t.x, t.z) - t.w / 2, ...items.filter((o) => o.solid && (isSeat(o) || isKitchen(o) || isFocus(o) || /bed$/.test(o.kind))).map((o) => between(o, t)));
    return Math.min(12, ...cook.map((k) => between(t, k))) * 0.4 - air * 4 - Math.min(chairsAt(t, items).length, 5) - t.w;
  };
  return tables.sort((a, b) => cost(a) - cost(b)).slice(1).map((t) => [t, ...chairsAt(t, items)]);
}

export function faults(r: Shape, items: Item[]): Fault[] {
  const out: Fault[] = [];
  if (!items.some(isSeat)) out.push('seats');
  if (items.some((w) => exposed(r, w, items))) out.push('laundry');
  if (spareTables(r, items).length) out.push('repeat');
  return out;
}
