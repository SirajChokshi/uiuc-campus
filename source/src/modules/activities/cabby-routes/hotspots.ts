import type { WorldData, XZ } from '../../../core/data.ts';
import type { Hotspot } from '../cabby-core/api.ts';
import { dist } from '../graph.ts';
import { clock, leaving, periodOf, roleIndex, ROLES, type Period, type Role } from './demand.ts';

interface Area { name: string; at: XZ; radius: number }
type Busy = [string, number][];

const AREAS: [key: string, name: string, radius: number, at: string][] = [
  ['ike', 'Ikenberry Commons', 230, "Nugent Hall|Wassaja Hall|Hopkins Hall|Bousfield Hall|Weston Hall|Barton Hall|Snyder Hall"],
  ['par', 'PAR and FAR', 200, "Saunders Hall|Carr Hall|Babcock Hall|Blaisdell Hall|Oglesby Hall|Trelease Hall"],
  ['isr', 'Illinois Street Residences', 170, "Townsend Hall|Wardall Hall|Daniels Hall|Hendrick House"],
  ['six', 'Campustown', 200, "Hub Champaign Daniel|Bromley Hall|Sherman Hall|Illini Tower|Presby Hall"],
  ['terminal', 'Illinois Terminal', 180, "Illinois Terminal"],
  ['union', 'Illini Union', 200, "Illini Union"],
  ['north', 'Engineering Quad', 200, "John Bardeen Engineering Quadrangle|Grainger Engineering Library|Campus Instructional Facility"],
  ['south', 'South Quad', 200, "Business Instructional Facility|Wohlers Hall|South Quad"],
  ['green', 'Green Street', 220, "Murphy's Pub|Legends Bar & Grill|Joe's Brewery|Target"],
  ['kams', 'First and Green', 200, "KAMS|Brothers Bar & Grill|The Red Lion"],
  ['krannert', 'Krannert Center', 180, "Krannert Center"],
  ['arena', 'State Farm Center', 240, "State Farm Center"],
  ['arc', 'The ARC', 170, "Activities and Recreation Center"],
  ['park', 'Research Park', 260, "EnterpriseWorks|Atkins Building|YAHOO Building"],
  ['downtown', 'Downtown Champaign', 280, "Esquire Lounge|Brass Rail|Seven Saints|Blind Pig Brewpub|Bentley's Pub|Barrelhouse 34"],
  ['downtown2', 'Downtown Urbana', 280, "Rose Bowl Tavern|Bunny's Tavern|The Old Sipyard|Gallery Art Bar"],
];
let owners: Map<string, string> | undefined;
const lengths = new Uint8Array(128);
const located = new WeakMap<WorldData, Map<string, Area>>();

function locate(data: WorldData): Map<string, Area> {
  const had = located.get(data);
  if (had) return had;
  if (!owners) { owners = new Map(); for (const [key, , , names] of AREAS) for (const n of names.split('|')) { owners.set(n, key); lengths[n.length] = 1; } }
  const hits = new Map<string, XZ[]>();
  const owner = (name: string) => (lengths[name.length] ? owners!.get(name) : undefined) ?? (name.charCodeAt(0) === 75 && name.startsWith('Krannert Center') ? 'krannert' : undefined);
  const note = (key: string, at: XZ) => { const l = hits.get(key); if (l) l.push(at); else hits.set(key, [at]); };
  for (const p of data.places ?? []) { const k = p?.at && p.name ? owner(p.name) : undefined; if (k) note(k, p.at); }
  for (const b of data.buildings ?? []) { const k = b?.name ? owner(b.name) : undefined; if (k && b.polygon?.[0]?.length) note(k, middle(b.polygon[0])); }
  for (const b of data.businesses ?? []) { const k = b?.at && b.name ? owner(b.name) : undefined; if (k) note(k, b.at); }
  const out = new Map<string, Area>();
  for (const [key, name, radius] of AREAS) {
    const l = hits.get(key);
    if (l) out.set(key, { name, at: middle(l.filter((p) => dist(p, l[0]) < 400)), radius });
  }
  located.set(data, out);
  return out;
}
const middle = (pts: XZ[]): XZ => { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; };

const DAY: [from: number, to: number, busy: Busy][] = [
  [6, 10, [['ike', 1.7], ['par', 1.5], ['isr', 1.4], ['terminal', 1.3]]],
  [10, 12, [['union', 1.4], ['north', 1.3], ['six', 1.2]]],
  [12, 14, [['green', 1.5], ['union', 1.4], ['downtown', 1.3]]],
  [14, 16, [['north', 1.3], ['south', 1.3], ['terminal', 1.2]]],
  [16, 18, [['north', 1.7], ['south', 1.6], ['union', 1.5], ['park', 1.4]]],
  [18, 20, [['union', 1.5], ['downtown', 1.5], ['south', 1.4], ['krannert', 1.3]]],
  [20, 22, [['six', 1.5], ['ike', 1.4], ['arc', 1.3], ['arena', 1.6]]],
  [22, 24, [['green', 1.7], ['downtown', 1.6], ['kams', 1.5], ['six', 1.3]]],
  [0, 2, [['green', 1.8], ['kams', 1.7], ['downtown', 1.7], ['downtown2', 1.4]]],
  [2, 4, [['green', 1.6], ['kams', 1.5], ['downtown', 1.4]]],
  [4, 6, [['terminal', 1.5], ['north', 1.2]]],
];

const tenth = (v: number) => Math.round(Math.min(1.8, Math.max(1.2, v)) * 10) / 10;

interface Spot { name: string; at: XZ; role: number; pull: number }

const TRADE: Record<string, Role> = { bar: 'bar', pub: 'bar', nightclub: 'bar', cafe: 'cafe', coffee: 'cafe', restaurant: 'food', fast_food: 'food', campus_dining: 'food', store: 'shop', grocery: 'shop', convenience: 'shop', hotel: 'stay', entertainment: 'fun', fitness: 'gym' };
const KIND: Record<string, Role> = { dorm: 'home', residential: 'home', apartments: 'home', academic: 'campus', university: 'campus', college: 'campus', library: 'study', dining: 'food', stadium: 'fun', arena: 'fun', hotel: 'stay', office: 'work' };
const SAMPLE = 400;

function sample(data: WorldData): Spot[] {
  const out: Spot[] = [];
  const each = <T>(list: readonly T[] | undefined, fn: (t: T) => void) => { if (list) for (let i = 0, k = Math.max(1, Math.ceil(list.length / SAMPLE)); i < list.length; i += k) if (list[i]) fn(list[i]); };
  each(data.places, (p) => { if (p.at && p.name && /^(landmark|quad|attraction)$/.test(p.kind)) out.push({ name: p.name, at: p.at, role: roleIndex('campus'), pull: 3 }); });
  each(data.buildings, (b) => { const r = b.name && Object.hasOwn(KIND, b.kind) ? KIND[b.kind] : undefined; if (r && b.name && b.polygon?.[0]?.length) out.push({ name: b.name, at: b.polygon[0][0], role: roleIndex(r), pull: 1 + Math.min(1, (b.levels || 1) / 6) }); });
  each(data.businesses, (b) => { const r = Object.hasOwn(TRADE, b.category) ? TRADE[b.category] : undefined; if (r && b.at && b.name) out.push({ name: b.name, at: b.at, role: roleIndex(r), pull: 1 }); });
  return out;
}

export class Hotspots {
  private areas: Map<string, Area>;
  private known: boolean;
  private cache = new Map<number, Hotspot[]>();
  private data: WorldData;
  private pool?: Spot[];
  private scale: number;

  constructor(data: WorldData) {
    const b = data.manifest.bounds;
    this.data = data;
    this.scale = Math.min(b.maxX - b.minX, b.maxZ - b.minZ);
    this.areas = locate(data);
    this.known = DAY.every(([, , busy]) => busy.filter(([k]) => this.areas.has(k)).length >= 2);
  }

  at(hour: number): Hotspot[] {
    const h = Math.floor(clock(hour));
    let out = this.cache.get(h);
    if (!out) this.cache.set(h, (out = this.known ? this.authored(h) : this.derived(h)));
    return out;
  }

  surge(p: XZ, hour: number) {
    let s = 1;
    for (const q of this.at(hour)) if (q.surge > s && dist(q.at, p) <= q.radius) s = q.surge;
    return s;
  }

  private authored(h: number): Hotspot[] {
    const [from, to, busy] = DAY.find(([a, b]) => h >= a && h < b)!;
    const k = h - from, n = to - from;
    return busy.filter(([key]) => this.areas.has(key)).map(([key, surge], i) => {
      const a = this.areas.get(key)!;
      const wobble = n > 2 ? ((k + i) % 3 === 1 ? 0.1 : (k + i) % 3 === 2 ? -0.1 : 0) : 0;
      return { name: a.name, at: [a.at[0], a.at[1]] as XZ, radius: a.radius, surge: tenth(surge + wobble) };
    }).sort((a, b) => b.surge - a.surge);
  }

  private derived(h: number): Hotspot[] {
    const period: Period = periodOf(h), mix = leaving(period), radius = Math.max(60, Math.min(220, this.scale * 0.12));
    const pool = (this.pool ??= sample(this.data));
    const order = ROLES.map((_, i) => i).sort((a, b) => mix[b] - mix[a]);
    const out: Hotspot[] = [];
    const peak = period === 'night' || period === 'late' ? 1.7 : period === 'midday' ? 1.4 : 1.6;
    const want = period === 'midday' ? 2 : period === 'night' ? 4 : 3;
    const take = (name: string, at: XZ) => {
      if (out.length >= want || out.some((o) => o.name === name || dist(o.at, at) < radius * 1.2)) return;
      out.push({ name, at: [at[0], at[1]], radius: Math.round(radius), surge: tenth(peak - out.length * 0.1 - (h % 2) * 0.1) });
    };
    for (const role of order) {
      if (out.length >= want) break;
      const of = pool.filter((p) => p.role === role);
      if (!of.length) continue;
      let best: Spot = of[0], top = -1;
      const step = Math.max(1, Math.floor(of.length / 24));
      for (let i = h % step; i < of.length; i += step) {
        const p = of[i];
        if (out.some((o) => dist(o.at, p.at) < radius * 1.2)) continue;
        let v = p.pull;
        for (let j = 0; j < of.length; j += step) if (dist(of[j].at, p.at) < radius) v += of[j].pull;
        if (v > top) { top = v; best = p; }
      }
      if (top > 0) take(best.name, best.at);
    }
    for (const p of pool) { if (out.length >= 2) break; take(p.name, p.at); }
    return out;
  }
}
