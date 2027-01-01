import type { XZ } from '../../../../core/data.ts';
import type { Gig, GigCategory, GigNeed, GigSort, GigsService } from '../../cabby-core/api.ts';

export type View = 'list' | 'map';
export interface Filters { category: GigCategory | null; sort: GigSort; view: View }

export const ORDER: readonly GigCategory[] = ['delivery', 'moving', 'errand', 'driving', 'service', 'other'];
export const SORTS: readonly { id: GigSort; name: string; about: string; glyph: string }[] = [
  { id: 'best', name: 'Best', about: 'Top picks for where you are', glyph: 'sparkle' },
  { id: 'pay', name: 'Highest pay', about: 'Biggest payout first', glyph: 'cash' },
  { id: 'near', name: 'Nearest', about: 'Shortest trip to the start', glyph: 'locate' },
  { id: 'quick', name: 'Quickest', about: 'Shortest jobs first', glyph: 'timer' },
];

export const PAGE = 20, HEROES = 5, PINS = 12, NEEDS = 3;

export const session: Filters = { category: null, sort: 'best', view: 'list' };
export function resetSession() { session.category = null; session.sort = 'best'; session.view = 'list'; }

export const catOf = (g: Gig): GigCategory => (ORDER.includes(g.category) ? g.category : 'other');
const num = (v: number, d = 0) => (Number.isFinite(v) ? v : d);
export const metres = (g: Gig) => (g.startsHere ? 0 : Math.max(0, num(g.distance)));
export const isHere = (g: Gig) => g.startsHere || metres(g) < 25;
const length = (g: Gig) => (num(g.seconds) > 0 ? g.seconds : Infinity);

export interface Chip { id: GigCategory; count: number }

export function chips(all: readonly Gig[], given: readonly { id: GigCategory }[], chosen: GigCategory | null): Chip[] {
  const n = new Map<GigCategory, number>();
  for (const g of all) n.set(catOf(g), (n.get(catOf(g)) ?? 0) + 1);
  const order = [...new Set([...given.map((c) => c.id).filter((c) => ORDER.includes(c)), ...ORDER])];
  return order.filter((c) => n.has(c) || c === chosen).map((id) => ({ id, count: n.get(id) ?? 0 }));
}

export function arrange(list: readonly Gig[], f: Pick<Filters, 'category' | 'sort'>): Gig[] {
  const out = list.filter((g) => !f.category || catOf(g) === f.category);
  switch (f.sort) {
    case 'best': return out.sort((a, b) => Number(!!a.blocked) - Number(!!b.blocked));
    case 'pay': return out.sort((a, b) => num(b.pay) - num(a.pay));
    case 'near': return out.sort((a, b) => metres(a) - metres(b));
    case 'quick': return out.sort((a, b) => (length(a) === length(b) ? 0 : length(a) < length(b) ? -1 : 1));
    default: { const never: never = f.sort; return never; }
  }
}

export function split(list: readonly Gig[], sort: GigSort): { heroes: Gig[]; rest: Gig[] } {
  if (sort !== 'best') return { heroes: [], rest: [...list] };
  const heroes = list.filter((g) => g.featured && !g.blocked).slice(0, HEROES);
  return { heroes, rest: list.filter((g) => !heroes.includes(g)) };
}

export interface Board { all: Gig[]; chips: Chip[]; list: Gig[]; heroes: Gig[]; rest: Gig[];   held: string }

export function heldBy(list: readonly Gig[]): string {
  const why = list[0]?.blocked ?? '';
  return why && list.length > 1 && list.every((g) => g.blocked === why) ? why : '';
}

export function board(gigs: GigsService, f: Filters): Board {
  const busy = gigs.active()?.gig.id;
  const open = (l: readonly Gig[]) => (busy ? l.filter((g) => g.id !== busy) : [...l]);
  const all = open(gigs.list({ sort: 'best' }));
  const plain = !f.category && f.sort === 'best';
  const list = arrange(plain ? all : open(gigs.list({ category: f.category ?? undefined, sort: f.sort })), f);
  return { all, chips: chips(all, gigs.categories() ?? [], f.category), list, ...split(list, f.sort), held: heldBy(all) };
}

export function signature(gigs: GigsService): string {
  const a = gigs.active(), s = gigs.stats();
  const rows = gigs.list().map((g) => [g.id, g.title, g.client, g.category, g.label, Math.round(num(g.pay)), g.estimate, span(g.seconds), isHere(g), g.client ? '' : g.where, g.blocked, g.completions, g.medal, g.featured, (g.needs ?? []).map((n) => `${n.label}${n.met ? '+' : '-'}`).join('/')].join(',')).sort();
  return [a ? `${a.gig.id}:${a.enRoute}` : '', s.earned, s.done, gigs.saved().map((g) => g.id).join(','), rows.join(';')].join('|');
}

export function greeting(hour: number): string {
  const h = ((num(hour, 12) % 24) + 24) % 24;
  return h < 5 || h >= 22 ? 'Up late?' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export const spent = (seconds: number) => (num(seconds) > 0 && seconds < 60 ? `${Math.max(1, Math.round(seconds))} sec` : span(seconds));

export function span(seconds: number): string {
  if (!(num(seconds) > 0)) return '';
  const m = Math.max(1, Math.round(seconds / 60));
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const blocks = (n: GigNeed) => !n.met && n.kind !== 'skill' && n.kind !== 'rank';

export function needsOf(g: Gig, max = NEEDS): { shown: GigNeed[]; more: number } {
  const all = (g.needs ?? []).filter((n) => n?.label?.trim() && n.kind !== 'skill').sort((a, b) => Number(blocks(b)) - Number(blocks(a)));
  return all.length > max ? { shown: all.slice(0, max - 1), more: all.length - max + 1 } : { shown: all, more: 0 };
}


export interface Inset { top: number; right: number; bottom: number; left: number }

const isXZ = (p: XZ | undefined): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
export const placeOf = (g: Gig, me: XZ): XZ => (g.startsHere || !isXZ(g.at) ? me : g.at);

export function fit(pts: readonly XZ[], w: number, h: number): { center: XZ; span: number } {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = Math.min(Math.max(40, w) / Math.max(1, x1 - x0), Math.max(40, h) / Math.max(1, z1 - z0));
  return { center: [(x0 + x1) / 2, (z0 + z1) / 2], span: Math.max(500, Math.min(Math.max(40, w), Math.max(40, h)) / k) };
}

export function spread(pts: readonly [number, number][], size: [number, number], f: { w: number; h: number }, pad: Inset): [number, number][] {
  const out = pts.map(([x, y]): [number, number] => [x, y]);
  const [sw, sh] = size;
  const hold = (p: [number, number]) => {
    p[0] = Math.min(f.w - pad.right, Math.max(pad.left, p[0]));
    p[1] = Math.min(f.h - pad.bottom, Math.max(pad.top, p[1]));
  };
  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j], dx = b[0] - a[0], dy = b[1] - a[1];
      const px = sw - Math.abs(dx), py = sh - Math.abs(dy);
      if (px <= 0 || py <= 0) continue;
      moved = true;
      if (py / sh <= px / sw) { const s = (dy < 0 ? -1 : 1) * (py / 2 + 0.5); a[1] -= s; b[1] += s; }
      else { const s = (dx < 0 ? -1 : 1) * (px / 2 + 0.5); a[0] -= s; b[0] += s; }
    }
    out.forEach(hold);
    if (!moved) break;
  }
  return out;
}

export function clusters(list: readonly Gig[], max = PINS): Gig[][] {
  const out: Gig[][] = [];
  let here: Gig[] | undefined;
  for (const g of list) {
    if (g.startsHere && here) { here.push(g); continue; }
    if (out.length >= max) continue;
    const c = [g];
    if (g.startsHere) here = c;
    out.push(c);
  }
  return out;
}
