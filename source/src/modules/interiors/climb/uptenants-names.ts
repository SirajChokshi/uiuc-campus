import type { Building, Business, Entrance } from '../../../core/data.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import type { Door } from '../plan.ts';

export interface Front { key: string; name: string; t?: Business; f: InteriorFloor;   rooms: Set<string>; main: InteriorRoom }
export interface Board { fronts: Front[];   hall?: string }

export const signed = new WeakSet<Door>();
const boards = new WeakMap<InteriorFloor, Board>();
const fronts = new WeakMap<InteriorRoom, Front>();
export const boardOn = (f: InteriorFloor) => boards.get(f);
export function signUp(g: InteriorFloor, b: Board) {
  boards.set(g, b);
  for (const q of b.fronts) { boards.set(q.f, b); fronts.set(q.main, q); }
}

const tidy = (n: string) => n.replace(/\s*\(.*\)$/, '').replace(/,?\s+(inc\.?|llc|ltd\.?|corp\.?|pllc|llp)$/i, '').trim() || n;
export function brief(name: string, max = 26, brand?: string) {
  let n = tidy(name);
  if (n.length <= max) return n;
  n = n.replace(/^The /, '').replace(/\s+(Department|Services|Group)$/i, '').replace(/^City of \w+ /, '').replace(/\bDepartment\b/, 'Dept.').replace(/\bDevelopment\b/, 'Dev.');
  if (n.length <= max) return n;
  if (brand && brand.length <= max) return brand;
  const w = n.split(' ');
  while (w.length > 1 && w.join(' ').length > max) w.pop();
  while (w.length > 1 && /^(and|&|of|for|the|at)$/i.test(w[w.length - 1])) w.pop();
  return w.join(' ');
}
export const signName = (q: Front) => tidy(q.name);

export function upWay(r: InteriorRoom, area: number) {
  const q = fronts.get(r);
  return q && area >= 10 ? { name: brief(q.name, 24, q.t?.brand), score: 8 + Math.min(6, area / 40) } : undefined;
}

const bare = (s: string | undefined) => (s ?? '').normalize('NFD').toLowerCase().replace(/^\s*the\s+/, '').replace(/\s+(main\s+)?(entrance|entry|door|stairs?)$/, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
export function upDoorName(b: Pick<Building, 'name'>, e: Pick<Entrance, 'name'> | undefined, tenants: readonly Business[] | undefined, shown: string | undefined) {
  if (!e?.name || !tenants?.length) return undefined;
  const door = bare(e.name);
  if (door.length < 4 || door === bare(shown) || door === bare(b.name)) return undefined;
  const hits = tenants.filter((t) => bare(t.name) === door);
  return hits.length === 1 && Math.round(Number(hits[0].level) || 0) !== 0 ? hits[0].name : undefined;
}
