import type { Polygon, WorldData, XZ } from '../../core/data.ts';
import { centroid, ringArea } from '../../core/geo.ts';

export type Visitor = 'coach' | 'school';

export type SiteRole = Visitor | 'foodtruck';

export interface BusSite {
  id: string;
  role: SiteRole;
  x: number; z: number;
  footprint?: Polygon;
  reach: number;
  count: number;
  signs?: readonly string[];
}

const TERMINAL = /\b(terminal|intermodal|(bus|transit|train|rail(way)?) station)\b/i;
const SCHOOL = /\b(elementary|middle|high|primary|grade|intermediate)\s+school\b/i;
const TRIP = /\b(museum|planetarium|observatory|zoo)\b/i;
const VENUE = /\b(conference|convention)\s+cent(er|re)\b|\bperforming arts\b|\bcivic arena\b/i;
const SUPPORT = /\b(annex|library|storage|warehouse|garage|parking)\b/i;
const VENUE_AREA = 2000;
const OUTBOUND = ['CHICAGO', "O'HARE"];

export const isHub = (s: BusSite) => s.role === 'coach' && !!s.signs;

export function busSites(data: WorldData): BusSite[] {
  const out: BusSite[] = [];
  const add = (id: string, role: SiteRole, [x, z]: XZ, o: Partial<BusSite>, apart: number, footprint?: Polygon) => {
    if (Number.isFinite(x + z) && !out.some((s) => Math.hypot(s.x - x, s.z - z) < (s.role === role ? apart : role === 'foodtruck' ? 250 : 0))) out.push({ id, role, x, z, reach: 130, count: 1, footprint, ...o });
  };
  const buildings = (data.buildings ?? []).filter((b) => b.polygon?.[0]?.length > 2 && b.name && b.kind !== 'utility' && b.kind !== 'house' && b.kind !== 'residential')
    .map((b) => ({ b, name: b.name!, area: Math.abs(ringArea(b.polygon[0])), at: centroid(b.polygon[0]) })).sort((p, q) => q.area - p.area);
  const byId = new Map(buildings.map((q) => [q.b.id, q.b.polygon]));
  const places = (data.places ?? []).filter((p) => p.at && p.name);
  const shape = (id?: string) => (id ? byId.get(id) : undefined);

  const hub: Partial<BusSite> = { count: 2, reach: 110, signs: OUTBOUND };
  for (const { b, name, area, at } of buildings) if (TERMINAL.test(name) && area > 300) add(b.id, 'coach', at, hub, 500, b.polygon);
  for (const p of places) if (p.kind === 'station') add(p.id, 'coach', p.at, hub, 500, shape(p.buildingId));

  for (const { b, name, at } of buildings) if (b.kind === 'school' || ((b.kind === 'academic' || b.kind === 'other') && SCHOOL.test(name))) add(b.id, 'school', at, {}, 300, b.polygon);

  const trip: Partial<BusSite> = { reach: 160 };
  for (const { b, name, at } of buildings) if (TRIP.test(name)) add(b.id, 'school', at, trip, 300, b.polygon);

  for (const { b, name, area, at } of buildings) if (((b.kind === 'stadium' || b.kind === 'arena') && area > 6000) || (VENUE.test(name) && area > VENUE_AREA && !SUPPORT.test(name))) add(b.id, 'coach', at, { reach: 180 }, 400, b.polygon);

  for (const p of places) if (TRIP.test(p.name)) add(p.id, 'school', p.at, trip, 400, shape(p.buildingId));

  const biz = (data.businesses ?? []).filter((b) => b.at);
  const vendors = biz.filter((b) => b.storefront === 'mobile');
  const pitch: Partial<BusSite> = { reach: 170 };
  const food = (id: string, at: XZ, footprint?: Polygon) => { if (!vendors.some((v) => Math.hypot(v.at[0] - at[0], v.at[1] - at[1]) < 200)) add(id, 'foodtruck', at, pitch, 450, footprint); };
  for (const p of places) if (p.kind === 'quad') food(p.id, p.at);
  for (const { b, at } of buildings) if (b.kind === 'dining') food(b.id, at, b.polygon);
  for (const b of biz) if (/dining (hall|cent)/i.test(b.subcategory ?? '')) food(b.id, b.at, shape(b.buildingId));
  return out;
}

export function visitorAt(sites: readonly BusSite[], x: number, z: number, major: boolean, hour: number, r: number, q: number): { role: Visitor; hub?: boolean } | null {
  const near = (f: (s: BusSite) => boolean, R: number) => sites.some((s) => f(s) && Math.hypot(s.x - x, s.z - z) < R);
  const schoolTime = (hour >= 7 && hour < 9.5) || (hour >= 14 && hour < 16.5), day = hour >= 8 && hour < 16;
  const school = schoolTime || day ? (near((s) => s.role === 'school', 450) ? 0.08 : schoolTime ? 0.04 : 0.015) : 0;
  const hub = hour >= 5 && hour < 23.5 && near(isHub, 500);
  const coach = hub ? 0.1 : major && hour >= 7 && hour < 22 ? (near((s) => s.role === 'coach', 400) ? 0.04 : 0.008) : 0;
  if (r >= school + coach) return null;
  return q * (school + coach) < school ? { role: 'school' } : { role: 'coach', hub };
}
