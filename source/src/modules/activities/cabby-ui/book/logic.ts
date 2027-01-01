import { policeMatters } from '../../peaceful-cabby/index.ts';
import type { XZ } from '../../../../core/data.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { placeOf } from '../../cabby-riders/places.ts';
import type { BookingDriver, BookingPlace, BookingQuote, BookingState, BookingTier } from '../../cabby-core/api.ts';

export const away = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const isAt = (p: unknown): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
export const samePlace = (a: BookingPlace | null | undefined, b: BookingPlace | null | undefined) => !!a && !!b && ((a.id === b.id && a.id !== 'waypoint') || away(a.at, b.at) < 25);


export function etaParts(sec: number): [string, string] {
  const s = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  if (s < 55) return [String(Math.max(5, Math.ceil(s / 5) * 5)), 'sec'];
  const m = Math.max(1, Math.round(s / 60));
  return m < 60 ? [String(m), 'min'] : [(m / 60).toFixed(1).replace(/\.0$/, ''), 'hr'];
}
export const eta = (sec: number) => etaParts(sec).join(' ');

export function firstName(name: string | undefined) {
  const n = (name ?? '').trim();
  if (!n || /driver/i.test(n)) return 'your driver';
  return n.split(/\s+/)[0];
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const tripsText = (n: number) => (n > 0 ? `${Math.round(n).toLocaleString('en-US')} ${Math.round(n) === 1 ? 'trip' : 'trips'}` : 'New driver');

export const STAR_WORDS = ['Choose a rating', 'Rough ride', 'Not great', 'It was fine', 'Good ride', 'Excellent!'];


const CARS: [VehicleKind, RegExp][] = [
  ['taxi', /\b(taxi|cab|taxicab)\b/],
  ['van', /\b(mini)?van\b|minivan|people carrier|\bmpv\b|odyssey|sienna|caravan|pacifica|sprinter/],
  ['pickup', /pick-?up|\btruck\b|f-?150|silverado|tacoma|tundra/],
  ['suv', /\bsuv\b|crossover|\bjeep\b|4x4|off-?road|rav4|cr-?v|highlander|explorer|tahoe|suburban|outback|forester|model y|escape\b/],
  ['sports', /sport|coup[eé]|roadster|convertible|muscle|supercar|track edition|legend edition|mustang|corvette|camaro|miata|porsche/],
  ['hatchback', /hatch|compact|wagon|estate|\bgolf\b|\bfit\b|prius|subcompact/],
];

export function carKind(text: string): VehicleKind {
  const t = (text ?? '').toLowerCase();
  for (const [kind, re] of CARS) if (re.test(t)) return kind;
  return 'sedan';
}

export const paintOf = (p: string | undefined) => (p && /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl)a?\([\d\s.,%/]+\))$/i.test(p.trim()) ? p.trim() : '#a7aaad');

export const OPTIONS: Record<BookingTier, { kind: VehicleKind; paint: string; blurb: string }> = {
  standard: { kind: 'sedan', paint: '#aeb4bd', blurb: 'Affordable, everyday rides' },
  comfort: { kind: 'suv', paint: '#1b1c1f', blurb: 'Nicer cars, top drivers' },
};


export type PlaceGroup = 'saved' | 'sights' | 'food' | 'coffee' | 'bars' | 'shops' | 'outdoors' | 'fun';

export const GROUPS: Record<PlaceGroup, string> = {
  saved: 'Saved', sights: 'Sights', food: 'Food', coffee: 'Coffee & treats', bars: 'Bars', shops: 'Shopping', outdoors: 'Parks', fun: 'Fun',
};

export const MORE: Partial<Record<PlaceGroup, string>> = { food: 'kind:food', coffee: 'kind:coffee', bars: 'kind:bar', shops: 'kind:shop', outdoors: 'kind:park', fun: 'kind:fun' };

const NOTED: Record<string, [PlaceGroup, string]> = {
  restaurant: ['food', 'food'], 'quick bite': ['food', 'food'], coffee: ['coffee', 'cup'], dessert: ['coffee', 'gift'], bar: ['bars', 'drink'],
  shopping: ['shops', 'bag'], groceries: ['shops', 'bag'], entertainment: ['fun', 'sparkle'], fitness: ['fun', 'trophy'],
  park: ['outdoors', 'tree'], garden: ['outdoors', 'tree'], museum: ['fun', 'photo'], theater: ['fun', 'music'],
};

const isHome = (p: BookingPlace) => /^home\b/i.test(p.note ?? '') || /^home$/i.test(p.name) || p.id === 'home';
const isPin = (p: BookingPlace) => /waypoint|pinned|map pin/i.test(p.note ?? '') || /waypoint/i.test(p.name);
const isRecent = (p: BookingPlace) => /recent/i.test(p.note ?? '');

const KNOWN = { station: ['sights', 'bus'], bar: ['bars', 'drink'], library: ['sights', 'book'], dorm: ['sights', 'home'], stadium: ['sights', 'trophy'] } as const;
const KINDS: [PlaceGroup, string, RegExp][] = [
  ['sights', 'bus', /terminal|\bstation\b|amtrak|airport|transit/],
  ['sights', 'trophy', /stadium|arena|armory|recreation|\barc\b|\bcrce\b|\bfield\b|red grange/],
  ['fun', 'music', /krannert center|performing|theat|music/],
  ['fun', 'photo', /museum|gallery|japan house|spurlock/],
  ['sights', 'book', /librar/],
  ['outdoors', 'tree', /quad|arboretum|garden|(?<!research )\bpark\b|plots|fountain|grove|woods|\blake\b|plaza/],
  ['coffee', 'cup', /coffee|caf[eé]|brewlab|starbucks|espresso|\btea\b|boba/],
  ['food', 'food', /dining|pizza|grill|restaurant|noodle|chipotle|kitchen|burger|taco|mia za|diner|bbq|sushi/],
  ['shops', 'bag', /target|walmart|market|\bstore\b|\bmall\b|meijer|schnucks|bookstore/],
  ['sights', 'camera', /statue|alma mater|gateway|observatory|tower|carillon/],
];

export function placeLook(p: BookingPlace): { group: PlaceGroup; glyph: string } {
  const note = p.note ?? '';
  if (isHome(p)) return { group: 'saved', glyph: 'home-fill' };
  if (isPin(p)) return { group: 'saved', glyph: 'flag' };
  if (/up next|objective|mission|quest/i.test(note)) return { group: 'saved', glyph: 'target' };
  if (/favou?rite|saved|\bwork\b/i.test(note)) return { group: 'saved', glyph: /work/i.test(note) ? 'briefcase' : 'star-fill' };
  if (isRecent(p)) return { group: 'saved', glyph: 'clock' };
  const noted = NOTED[note.toLowerCase()];
  if (noted) return { group: noted[0], glyph: noted[1] };
  const known = placeOf(p.name);
  if (known) return { group: KNOWN[known][0], glyph: KNOWN[known][1] };
  const t = `${p.name} ${note}`.toLowerCase().replace(/’/g, "'");
  const hit = KINDS.find(([, , re]) => re.test(t));
  return hit ? { group: hit[0], glyph: hit[1] } : { group: 'sights', glyph: 'building' };
}

export const NEAR = 150;

export function tidyPlaces(list: readonly BookingPlace[], avoid?: BookingPlace | null): BookingPlace[] {
  const out: BookingPlace[] = [];
  for (const p of list) {
    if (!p || !isAt(p.at) || !p.name || (avoid && samePlace(p, avoid))) continue;
    if (!out.some((q) => q.id === p.id || q.name === p.name)) out.push(p);
  }
  return out;
}

export function suggest(list: readonly BookingPlace[], here: XZ, n = 3): BookingPlace[] {
  const far = list.filter((p) => away(p.at, here) >= NEAR), pool = far.length ? far : list;
  const lead = pool.filter((p, i) => !isHome(p) || pool.findIndex(isHome) === i);
  return [...lead, ...pool.filter((p) => !lead.includes(p))].slice(0, n);
}

export function groupsOf(list: readonly BookingPlace[]): PlaceGroup[] {
  const count = new Map<PlaceGroup, number>();
  for (const p of list) { const g = placeLook(p).group; count.set(g, (count.get(g) ?? 0) + 1); }
  return (Object.keys(GROUPS) as PlaceGroup[]).filter((g) => (count.get(g) ?? 0) >= (g === 'saved' ? 1 : 2));
}

export function waypointName(at: XZ, raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return '';
  if (!raw.startsWith('[')) return raw;
  try { const [x, z, n] = JSON.parse(raw); return Math.abs(x - at[0]) <= 1 && Math.abs(z - at[1]) <= 1 ? String(n ?? '') : ''; } catch { return ''; }
}

export function pickedPlace(at: XZ, list: readonly BookingPlace[], name: string): BookingPlace {
  let best: BookingPlace | undefined, low = 40;
  for (const p of list) {
    if (!isAt(p.at)) continue;
    const d = away(p.at, at) - (isPin(p) ? 5 : 0);
    if (d < low) { low = d; best = p; }
  }
  const plain = /^(your )?waypoint$/i;
  if (best) return plain.test(best.name) && name ? { ...best, name } : best;
  return { id: `pin:${Math.round(at[0])},${Math.round(at[1])}`, name: name || 'Dropped pin', at: [at[0], at[1]], note: 'Waypoint' };
}

export function inGroup(list: readonly BookingPlace[], g: PlaceGroup, more: readonly BookingPlace[] = []): BookingPlace[] {
  return tidyPlaces([...list, ...more.filter((p) => p?.note && NOTED[p.note.toLowerCase()])].filter((p) => p && placeLook(p).group === g));
}

export function brief(name: string, most = 26) {
  if (name.length <= most) return name;
  const cut = name.replace(/\s+(for|of|at|and|&)\s+(the\s+)?.*$/i, '');
  return cut.length >= 6 && cut.length <= most ? cut : `${name.slice(0, most - 1).replace(/[\s,]+\S*$/, '')}…`;
}


export class Quotes {
  private ask: (p: BookingPlace, t: BookingTier) => BookingQuote | null;
  private kept = new Map<string, BookingQuote | null>();
  private from: XZ | null = null;
  private ctx = '';
  private since = 0;
  constructor(ask: (p: BookingPlace, t: BookingTier) => BookingQuote | null) { this.ask = ask; }

  at(from: XZ, ctx: string, now = 0) {
    if (this.from && this.ctx === ctx && away(this.from, from) < 60 && now - this.since < 45) return;
    this.kept.clear(); this.from = [from[0], from[1]]; this.ctx = ctx; this.since = now;
  }
  get(p: BookingPlace, t: BookingTier): BookingQuote | null {
    const k = `${t}|${p.id}|${Math.round(p.at[0])},${Math.round(p.at[1])}`;
    if (this.kept.has(k)) return this.kept.get(k)!;
    let q: BookingQuote | null = null;
    try { q = this.ask(p, t); } catch (e) { console.warn('[cabby] quote', e); }
    if (q && !Number.isFinite(q.fare)) q = null;
    this.kept.set(k, q);
    return q;
  }
  clear() { this.kept.clear(); this.from = null; }
}

export function pickTier(quotes: readonly BookingQuote[], want: BookingTier): BookingTier | null {
  return (quotes.find((q) => q.tier === want && q.affordable) ?? quotes.find((q) => q.affordable))?.tier ?? null;
}


export function progress(left: number, total: number, most = 0): number {
  const all = Math.max(total || 0, most || 0, left || 0);
  return all > 0 ? Math.min(1, Math.max(0, 1 - left / all)) : 0;
}

export function tipChoices(fare: number): number[] {
  if (!(fare > 20)) return [1, 2, 5];
  const step = fare > 200 ? 5 : 1, r = (k: number) => Math.max(1, Math.round((fare * k) / step) * step);
  const a = r(0.1), b = Math.max(a + step, r(0.15)), c = Math.max(b + step, r(0.2));
  return [a, b, c];
}

export const lastKey = (l: NonNullable<BookingState['last']>) => `${l.place}|${l.fare}|${l.driver?.name ?? ''}|${l.driver?.seed ?? ''}`;
export const driverKey = (d: BookingDriver | null) => (d ? `${d.name}|${d.plate}|${d.car}` : '');

export function refusalLook(why: string): { glyph: string; title: string; tone: 'orange' | 'red' | 'blue' | 'gray' } {
  const w = why.toLowerCase();
  if (policeMatters() && /police|chase|wanted|cops|arrest/.test(w)) return { glyph: 'shield', title: 'Drivers are steering clear', tone: 'red' };
  if (/money|cash|afford|\$|funds|broke/.test(w)) return { glyph: 'wallet', title: 'You’re short on cash', tone: 'orange' };
  if (/outside|inside|indoor/.test(w)) return { glyph: 'door', title: 'Step outside first', tone: 'blue' };
  if (/online|offline|driving for|on shift|shift/.test(w)) return { glyph: 'steering', title: 'You’re on the clock', tone: 'blue' };
  if (/activit|mission|job|busy|finish/.test(w)) return { glyph: 'flag', title: 'You’ve got plans', tone: 'blue' };
  if (/foot|get out|get off|vehicle|driving|\bbus\b/.test(w)) return { glyph: 'person', title: 'Hop out first', tone: 'blue' };
  if (/street|road|reach|area|range/.test(w)) return { glyph: 'road', title: 'No pickup nearby', tone: 'orange' };
  if (/no (cars|drivers|cabs)|available|drivers/.test(w)) return { glyph: 'car', title: 'No cars available', tone: 'gray' };
  return { glyph: 'car', title: 'Rides unavailable', tone: 'gray' };
}


export const yawTo = (a: XZ, b: XZ) => Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));

export function yawAlong(path: readonly XZ[], p: XZ): number {
  if (path.length < 2) return 0;
  const { rest } = ahead(path, p);
  for (const q of rest) if (away(rest[0], q) > 30) return yawTo(rest[0], q);
  return yawTo(rest[0], rest[rest.length - 1]);
}

export function turn(from: number, to: number, t: number) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * t;
}

export function bounds(pts: readonly XZ[]) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  return { x0, x1, z0, z1 };
}

export function fitSpan(pts: readonly XZ[], iw: number, ih: number, mx = 40, my = 34): { center: [number, number]; span: number } {
  const b = bounds(pts), w = Math.max(140, b.x1 - b.x0), h = Math.max(140, b.z1 - b.z0);
  const k = Math.min(Math.max(40, iw - mx * 2) / w, Math.max(40, ih - my * 2) / h, 1.5);
  return { center: [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2], span: Math.min(iw, ih) / k };
}

export interface Rect { x: number; y: number; w: number; h: number }
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function placeLabel(x: number, y: number, w: number, h: number, room: Rect, line: readonly (readonly [number, number])[], dots: readonly (readonly [number, number])[]): Rect {
  const g = 15;
  const tries: [number, number, number][] = [[x - w / 2, y - g - h, 0], [x - w / 2, y + g, 1], [x + g, y - h / 2, 2], [x - g - w, y - h / 2, 2],
    [x - 14, y - g - h, 3], [x - w + 14, y - g - h, 3], [x - 14, y + g, 4], [x - w + 14, y + g, 4]];
  let best: Rect = { x: 0, y: 0, w, h }, low = Infinity;
  for (const [tx, ty, cost] of tries) {
    const r = { x: Math.max(room.x, Math.min(room.x + room.w - w, tx)), y: Math.max(room.y, Math.min(room.y + room.h - h, ty)), w, h };
    let c = cost + (Math.abs(r.x - tx) + Math.abs(r.y - ty)) * 0.6;
    for (const [px, py] of line) if (px > r.x - 4 && px < r.x + w + 4 && py > r.y - 4 && py < r.y + h + 4) c += 3;
    for (const [px, py] of [[x, y], ...dots]) c += overlap(r, { x: px - 13, y: py - 13, w: 26, h: 26 }) * 0.5;
    if (c < low) { low = c; best = r; }
  }
  return best;
}

export function sample(line: readonly (readonly [number, number])[], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 0; j < n; j++) out.push([ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n]);
  }
  return out;
}

export function ahead(path: readonly XZ[], p: XZ): { rest: XZ[]; off: number } {
  if (path.length < 2) return { rest: [...path], off: 0 };
  let best = 0, low = Infinity, cut: XZ = path[0];
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], dx = path[i + 1][0] - ax, dz = path[i + 1][1] - az, l = dx * dx + dz * dz;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / l)) : 0;
    const q: XZ = [ax + dx * t, az + dz * t], d = away(p, q);
    if (d < low) { low = d; best = i; cut = q; }
  }
  return { rest: [cut, ...path.slice(best + 1)], off: low };
}
