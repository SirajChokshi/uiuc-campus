import type { XZ } from '../../../../core/data.ts';
import { FOOD, SNACKS } from '../../goods.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Sites } from '../../sites.ts';
import type { Place, PlaceKind } from './api.ts';

const GREEK = /fraternity|sorority|\b(alpha|beta|gamma|delta|epsilon|zeta|theta|iota|kappa|lambda|sigma|omega|psi|phi|chi|tau)\b.*\b(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|sigma|omega|psi|phi|chi|tau|pi|rho|nu|mu)\b/i;
const SKIP = /^\d|annex|#|storage|utility|connector|parking|garage|church|chapel|newman|hillel|chabad|health|clinic|hospital|police|child|daycare|preschool|elementary|funeral|counsel|power plant|substation|loading|trailer|liquor|^kams?$|nuera|cannabis|sun ?n ?fun|ascend|leaf\b|spirits|\bpub\b|tavern|saloon|tobacco|vape|smoke shop|dispensary|koinonia|tire|locksmith|circle k|auto|food truck|ymca|ywca|car-x|car wash|development building|\bbank\b|credit union|^[A-Z](-\d)? Building/i;
const BY_NAME: [RegExp, PlaceKind][] = [
  [GREEK, 'greek'],
  [/librar/i, 'library'],
  [/engineer|siebel|computer|everitt|talbot|looms|physics|electrical|coordinated science|micro|nanonuclear|aerospace|mechanics|newmark|digital|supercomput|comput|beckman|robot/i, 'engineering'],
  [/krannert|music|smith memorial|art\b|arts|theat|design|foellinger|museum|auditorium|cinema|dance|\bband\b/i, 'arts'],
  [/stadium|arena|state farm|huff|armory|recreation|\barc\b|crce|gym|field|tennis|track|\bice\b|athletic|ubben|khan/i, 'sports'],
  [/dining|\bike\b|cafeteria/i, 'food'],
  [/residence|dorm|apartments|commons|lofts|flats|towers|weston|snyder|hopkins|scott hall|allen hall|busey|evans hall|barton|lundgren/i, 'dorm'],
];
const BY_KIND: Record<string, PlaceKind> = { academic: 'class', library: 'library', dorm: 'dorm', residential: 'dorm', stadium: 'sports', arena: 'sports', dining: 'food', commercial: 'shops', mixed_use: 'shops', quad: 'quad', park: 'quad', plaza: 'quad', garden: 'quad', sports: 'sports', theatre: 'arts', museum: 'arts' };

export function kindOf(name: string, kind = ''): PlaceKind {
  if (kind === 'quad' || kind === 'park' || kind === 'plaza' || kind === 'garden') return 'quad';
  if (kind === 'dorm' || /foundry|towers|apartments/i.test(name) && !GREEK.test(name)) return GREEK.test(name) ? 'greek' : 'dorm';
  if (/alma mater|union\b/i.test(name)) return 'quad';
  if (kind === 'library' || kind === 'stadium' || kind === 'arena' || kind === 'dining') return BY_KIND[kind];
  for (const [re, k] of BY_NAME) if (re.test(name)) return k;
  return BY_KIND[kind] ?? 'class';
}
const tidy = (n: string) => n.replace(/ \([\d, –-]+\)$/, '').replace(/ – .*$/, '');
const fine = (n: string | undefined): n is string => !!n && n.length > 3 && n.length < 42 && !SKIP.test(n) && !SOLEMN.test(n) && !UNSUITABLE.test(n);

interface Entry { name: string; kind: PlaceKind; at: XZ; bonus: number }
const cache = new WeakMap<Sites, Entry[]>();
function entries(sites: Sites): Entry[] {
  let list = cache.get(sites);
  if (list) return list;
  list = [];
  const bars = sites.shops.filter((q) => q.kind === 'bar');
  for (const l of sites.landmarks) {
    if (!fine(l.name) || (!l.known && bars.some((q) => (l.buildingId && q.building?.id === l.buildingId) || q.business.name?.toLowerCase() === l.name.toLowerCase()))) continue;
    const b = l.buildingId ? sites.geo.buildings.get(l.buildingId) : undefined;
    if (b && /hospital|medical|religious/.test(b.kind)) continue;
    const grand = l.known || (!b || /academic|library|stadium|arena|dorm/.test(b.kind)) && !sites.shops.some((q) => q.building?.id && q.building.id === b?.id || q.business.name === l.name);
    list.push({ name: tidy(l.name), kind: l.grounds ? 'quad' : kindOf(l.name, b?.kind), at: l.at, bonus: l.known ? 35 : grand ? 15 : 8 });
  }
  for (const b of sites.buildings) {
    if (!fine(b.name) || !BY_KIND[b.kind] && b.kind !== 'other') continue;
    const r = b.polygon?.[0];
    if (!r?.length) continue;
    let x = 0, z = 0;
    for (const q of r) { x += q[0]; z += q[1]; }
    const c: XZ = [x / r.length, z / r.length], door = b.entrances?.find((e) => e.main)?.at ?? b.entrances?.[0]?.at;
    list.push({ name: tidy(b.name), kind: kindOf(b.name, b.kind), at: door ?? c, bonus: door ? 5 : -10 });
  }
  for (const s of sites.shops) {
    const n = s.business.name;
    if (!fine(n) || !(FOOD.has(s.kind) || SNACKS.has(s.kind) || /books|apparel|sports|general/.test(s.kind))) continue;
    list.push({ name: tidy(n), kind: FOOD.has(s.kind) || SNACKS.has(s.kind) ? 'food' : 'shops', at: s.at, bonus: 0 });
  }
  cache.set(sites, list);
  return list;
}

export function placeAt(sites: Sites, p: XZ, kinds?: readonly PlaceKind[], r = 90): Place {
  const street = sites.streetAt(p) ?? 'the main road';
  let best: Entry | undefined, low = Infinity;
  for (const e of entries(sites)) {
    if (Math.abs(e.at[0] - p[0]) > r || Math.abs(e.at[1] - p[1]) > r) continue;
    const d = dist(e.at, p);
    if (d > r) continue;
    const v = d - e.bonus - (kinds?.includes(e.kind) ? 80 : 0);
    if (v < low) { low = v; best = e; }
  }
  return best ? { name: best.name, kind: best.kind, at: best.at, street } : { name: street, kind: 'street', at: p, street };
}

export function placesNear(sites: Sites, p: XZ, near: number, far: number, kinds?: readonly PlaceKind[]): Place[] {
  return entries(sites).filter((e) => (!kinds || kinds.includes(e.kind)) && Math.abs(e.at[0] - p[0]) < far && dist(e.at, p) >= near && dist(e.at, p) <= far)
    .sort((a, b) => b.bonus - a.bonus).slice(0, 30).map((e) => ({ name: e.name, kind: e.kind, at: e.at, street: '' }));
}

export const finishAt = (sites: Sites, p: XZ): Place => {
  const cost = (q: Entry) => dist(q.at, p) - q.bonus * 4 + (q.kind === 'dorm' || q.kind === 'greek' ? 80 : 0);
  const e = entries(sites).filter((q) => (q.bonus >= 15 || (q.kind !== 'food' && q.kind !== 'shops')) && Math.abs(q.at[0] - p[0]) < 220 && dist(q.at, p) < 220).sort((a, b) => cost(a) - cost(b))[0];
  const street = sites.streetAt(p) ?? 'the finish line';
  return e ? { name: e.name, kind: e.kind, at: e.at, street } : { name: street, kind: 'street', at: p, street };
};

export function finishes(sites: Sites, from: XZ, near: number, far: number): XZ[] {
  return entries(sites).filter((e) => e.bonus >= 15 && dist(e.at, from) > near && dist(e.at, from) < far).map((e) => e.at);
}
