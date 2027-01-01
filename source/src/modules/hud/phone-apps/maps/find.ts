import type { XZ } from '../../../../core/data.ts';
import { FAMILY, familyOf, servesCoffee, type PlaceLike } from '../../phone-os/map-style.ts';
import type { Pin } from '../../phone-os/map-view.ts';

export type Cat = 'food' | 'coffee' | 'landmarks' | 'homes';
export interface CatInfo { id: Cat; name: string; one: string; glyph: string; color: string; none: string }
export const CATS: readonly CatInfo[] = [
  { id: 'food', name: 'Food', one: 'Restaurant', glyph: 'food', color: FAMILY.food, none: 'No places to eat nearby' },
  { id: 'coffee', name: 'Coffee', one: 'Coffee', glyph: 'cup', color: FAMILY.coffee, none: 'No coffee shops nearby' },
  { id: 'landmarks', name: 'Landmarks', one: 'Landmark', glyph: 'columns', color: FAMILY.sight, none: 'No landmarks nearby' },
  { id: 'homes', name: 'Homes', one: 'Home', glyph: 'home', color: FAMILY.home, none: 'No homes yet' },
];
export const catOf = (id: unknown) => CATS.find((c) => c.id === id);

export interface Found extends PlaceLike {
  id: string; at: XZ; detail: string; weight: number; quiet?: boolean;
  home?: { address?: string; tagline?: string };
}
export interface Result<T extends Found = Found> { s: T; d: number }

const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const kindOf = (s: Found) => s.detail.split(' · ')[0] ?? '';

const DULL = /^(apartments|address|offices|parking|parking garage|power plant|commercial|fraternity house|sorority house|residence hall|hotel|athletics facility)$/i;
const STALL = /concession/i;

export function belongs(cat: Cat, s: Found): boolean {
  if (!s.name) return false;
  switch (cat) {
    case 'food': return !!s.kinds?.has('food') && !s.quiet && !servesCoffee(s) && !STALL.test(kindOf(s));
    case 'coffee': return !s.quiet && servesCoffee(s);
    case 'landmarks': return s.cat === 'landmark' && !s.quiet && !DULL.test(kindOf(s));
    case 'homes': return s.cat === 'home';
    default: { const never: never = cat; return never; }
  }
}

export function nearby<T extends Found>(cat: Cat, spots: readonly T[], from: XZ, limit = 15): Result<T>[] {
  let all: Result<T>[] = [];
  for (const s of spots) if (belongs(cat, s)) all.push({ s, d: far(s.at, from) });
  if (cat === 'landmarks' && all.length > limit) {
    const cost = (r: Result<T>) => r.d - r.s.weight * 320 - (kindOf(r.s) === 'Academic' ? 0 : 250);
    all = all.filter((r) => r.d >= 40).sort((a, b) => cost(a) - cost(b)).slice(0, limit * 2);
    all = dedupe(all).slice(0, limit);
    return all.sort((a, b) => a.d - b.d);
  }
  all.sort((a, b) => a.d - b.d);
  return dedupe(all).slice(0, limit);
}

function dedupe<T extends Found>(list: Result<T>[]): Result<T>[] {
  const out: Result<T>[] = [], seen = new Map<string, XZ[]>();
  for (const r of list) {
    const k = fold(r.s.name), at = seen.get(k);
    if (at?.some((p) => far(p, r.s.at) < 150)) continue;
    if (at) at.push(r.s.at); else seen.set(k, [r.s.at]);
    out.push(r);
  }
  return out;
}

export function describe(s: Found): { what: string; where: string } {
  if (s.home) {
    const addr = (s.home.address ?? '').replace(/,\s*[^,]+,\s*[A-Z]{2}(\s+\d{5}(-\d{4})?)?\s*$/, '').trim();
    const rest = addr.startsWith(`${s.name}, `) ? addr.slice(s.name.length + 2) : addr;
    return { what: 'Home', where: fold(rest) === fold(s.name) ? '' : rest };
  }
  const [what = '', ...rest] = s.detail.split(' · ');
  const nice = what === 'Academic' ? 'Campus building' : what === 'Place' || what === 'Poi' ? '' : what === 'Cafe' ? 'Café' : what;
  return { what: nice, where: rest.join(' · ').replace(/^in /, '') };
}

export function summary(s: Found, room = 30) {
  const { what, where } = describe(s);
  if (!what || !where) return what || where;
  const both = `${what} · ${where}`;
  if (both.length <= room) return both;
  return what === 'Campus building' || s.detail.includes(' · in ') ? where : what;
}

export function homeName(s: Found) {
  const m = /^\d+\s+(?:[NSEW]\.?\s+)?(.+?)(?:\s+(?:St|Ave|Dr|Rd|Blvd|Ct|Pl)\b\.?)?(?:,|\s+Apt\b|$)/.exec(s.name);
  return m ? m[1] : s.name;
}

export function status(line: string | undefined): { open: boolean; word: string; rest: string } | null {
  if (!line) return null;
  const m = /^(Open now|Open|Closed)(?:\s*·\s*|,\s*|\s+)?(.*)$/i.exec(line.trim());
  if (!m) return null;
  const open = /^open/i.test(m[1]);
  return { open, word: open ? 'Open' : 'Closed', rest: m[2] ? m[2][0].toUpperCase() + m[2].slice(1) : '' };
}

export const seconds = (m: number, mode: 'walk' | 'drive') => m / (mode === 'drive' ? 9 : 4);
export function minutes(sec: number) {
  const m = Math.max(1, Math.round(sec / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}

export function look(s: Found): { color: string; glyph: string } {
  const f = familyOf(s);
  return { color: s.cat === 'point' ? '#ff3b30' : FAMILY[f.family], glyph: f.glyph };
}

export function resultPins<T extends Found>(list: readonly Result<T>[], k: number, focus?: T): Pin[] {
  const placed: XZ[] = [], out: Pin[] = [];
  const order = focus ? [...list.filter((r) => r.s === focus), ...list.filter((r) => r.s !== focus)] : list;
  const hidden = (p: XZ) => !!focus && p !== focus.at && Math.abs(p[0] - focus.at[0]) * k < 26 && (p[1] - focus.at[1]) * k > -48 && (p[1] - focus.at[1]) * k < 16;
  for (const { s } of order) {
    const { color, glyph } = look(s), roomy = s === focus || (!hidden(s.at) && !placed.some((p) => far(p, s.at) * k < 26));
    if (roomy) placed.push(s.at);
    const on = s === focus;
    out.push(roomy ? { at: s.at, color, glyph, shape: on ? 'balloon' : 'round', size: on ? 14 : 10, label: s.name, ref: s } : { at: s.at, color, shape: 'dot', size: 4, ref: s });
  }
  return out;
}

export function frame(points: readonly XZ[], w: number, h: number, min = 260, max = 3200): { center: XZ; span: number } {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!points.length) return { center: [0, 0], span: 500 };
  const short = Math.min(w, h), k = Math.min(Math.max(60, w - 90) / Math.max(1, x1 - x0), Math.max(60, h - 80) / Math.max(1, z1 - z0));
  const span = Math.min(max, Math.max(min, short / k));
  return { center: [(x0 + x1) / 2, (z0 + z1) / 2 - (12 * span) / short], span };
}

export const remember = (ids: readonly string[], id: string, max = 4) => [id, ...ids.filter((i) => i !== id)].slice(0, max);
