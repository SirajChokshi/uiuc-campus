import type { AssetEntry } from '../../core/assets.ts';
import type { Area, Polygon, WorldData, XZ } from '../../core/data.ts';
import type { HeroSpec } from '../heroes/api.ts';
import { bbox, dist, inRing } from '../world/util.ts';
import { carry, fell } from '../world/sitecampus.ts';
import { claimsOf, share, type Claim } from './claims.ts';
import { SITES } from './sites.ts';

export interface Piece {
  id: string;
  surface: string;
  ring: XZ[];
  holes?: XZ[][];
  layer?: number;
  over?: true;
  base?: true;
  replaces?: string[];
  interim?: true;
  partOf?: string;
  door?: XZ;
}

export interface CampusSite {
  key: string;
  building: string;
  landmark: string;
  box: [number, number, number, number];
  fell?: XZ[];
  ground: Piece[];
}

export interface Report { laid: string[]; yielded: string[]; felled: string[] }

function rival(p: Piece, claims: Claim[]) {
  const b = bbox(p.ring), bed = p.surface === 'garden';
  const hit = claims.find((c) => c.kind === 'ground' && share(p.ring, b, c) > (p.base && c.flat ? 0.6 : 0.15));
  if (hit || !(bed || p.interim)) return hit;
  const row = claims.filter((c) => c.kind === 'cleared' && share(p.ring, b, c) > 0);
  return row.length && share(p.ring, b, ...row) > 0.4 ? row[0] : undefined;
}

const hasDoor = (s: HeroSpec, at: XZ) => !s.doors?.length || s.doors.some((d) => Math.hypot(s.origin[0] + d.at[0] - at[0], s.origin[2] + d.at[d.at.length - 1] - at[1]) < 3);

export function prepareSites(data: WorldData, entries: Iterable<AssetEntry>, params: URLSearchParams) {
  const skip = new Set(params.get('skip')?.split(','));
  if (!params.has('raw') && !skip.has('sitecampus') && !skip.has('world')) applySites(data, entries, skip);
}

export function sitesOn(data: WorldData, sites: CampusSite[] = SITES) {
  if (data.manifest?.fixture) return [];
  return sites.filter((s) => {
    const r = data.buildings.find((q) => q.id === s.building)?.polygon?.[0];
    if (!r || r.length < 3) return false;
    const b = bbox(r);
    return Math.max(Math.abs(b.minX - s.box[0]), Math.abs(b.minZ - s.box[1]), Math.abs(b.maxX - s.box[2]), Math.abs(b.maxZ - s.box[3])) < 4;
  });
}

export function applySites(data: WorldData, entries: Iterable<AssetEntry>, skip: ReadonlySet<string> = new Set(), sites: CampusSite[] = SITES): Report {
  const report: Report = { laid: [], yielded: [], felled: [] };
  const here = sitesOn(data, sites);
  if (!here.length) return report;
  const claims = claimsOf([...entries], skip), added: Area[] = [], ways = new Set<string>();
  for (const s of here) {
    const hero = claims.heroes.get(s.building) ?? claims.heroes.get(s.landmark);
    const beds: XZ[][] = [], laid: Piece[] = [], lapsed = new Map<string, string>();
    for (const p of s.ground) {
      if (p.door && hero && !hasDoor(hero.spec, p.door)) continue;
      const by = p.partOf ? lapsed.get(p.partOf) : rival(p, claims.list)?.owner;
      if (by) {
        lapsed.set(p.id, by);
        report.yielded.push(`campus:${s.key}/${p.id} -> ${by}`);
        continue;
      }
      if (p.surface === 'garden') beds.push(p.ring);
      laid.push(p);
    }
    for (const p of laid) {
      const id = `campus:${s.key}/${p.id}`;
      report.laid.push(id);
      for (const r of p.replaces ?? []) ways.add(r);
      if (p.surface === 'garden') { added.push({ id, kind: 'garden', polygon: [p.ring, ...(p.holes ?? [])] }); continue; }
      const polygon: Polygon = [p.ring, ...(p.holes ?? []), ...beds.filter((r) => r.every(([x, z]) => inRing(p.ring, x, z)))];
      added.push(carry(id, polygon, p.surface, p.layer ?? (p.base ? -0.5 : 0), p.over));
    }
  }
  const gone = here.flatMap((s) => s.fell ?? []);
  if (gone.length) data.props = data.props.map((t) => {
    if (t.kind !== 'tree' || !t.at || t.tags?.species || !gone.some((q) => dist(q, t.at) < 1)) return t;
    report.felled.push(t.id);
    return fell(t);
  });
  if (ways.size) data.roads = data.roads.filter((r) => !ways.has(r.id));
  if (added.length) data.areas = [...(ways.size ? data.areas.filter((a) => !ways.has(a.id)) : data.areas), ...added];
  return report;
}
