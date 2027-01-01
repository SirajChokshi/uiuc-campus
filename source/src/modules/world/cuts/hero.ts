import type { AssetEntry } from '../../../core/assets.ts';
import type { TerrainGrid, WorldData } from '../../../core/data.ts';
import { refitCut } from '../../heroes/refit.ts';

type Obj = Record<string, unknown>;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ids = (v: unknown) => [v].flat().filter((s): s is string => typeof s === 'string' && !!s);

const REPLACED: Record<string, string> = { 'lclb-sw-stair': 'osm:way/1529504587', 'lclb-se-stair': 'osm:way/1529504588' };

export const heroGround = (e: AssetEntry) => (e.extra?.hero as Obj | undefined)?.ground !== undefined;

export function heroesInWorld(d: WorldData, heroes: readonly AssetEntry[]): AssetEntry[] {
  if (!heroes.length) return [];
  const known = new Set((d.buildings ?? []).map((b) => b.id)), homed = new Set((d.homes ?? []).map((h) => h.buildingId)), out: AssetEntry[] = [];
  for (const e of heroes) {
    const h = (e.extra?.hero ?? {}) as Obj, o = h.origin, mine = ids(h.buildings);
    if (!h.ground || h.collision !== 'own' || !e.maps?.collider || !Array.isArray(o) || o.length < 3 || !o.slice(0, 3).every(num)) continue;
    if ((!mine.some((id) => known.has(id)) && !(typeof h.landmark === 'string' && h.landmark) && h.standalone !== true) || mine.some((id) => homed.has(id))) continue;
    const [ox, oy, oz] = o as number[], Y = (v: unknown) => (num(v) ? v + oy : v);
    const P = (p: unknown) => (Array.isArray(p) && num(p[0]) && num(p[1]) ? [p[0] + ox, p[1] + oz, ...(p.length > 2 ? [Y(p[2])] : [])] : p);
    const L = (l: unknown) => (Array.isArray(l) ? l.map(P) : l);
    const ground = ([h.ground].flat() as Obj[]).map(refitCut).map((c) => {
      if (!c || typeof c !== 'object' || Array.isArray(c)) return c;
      const by = c.built_by ?? c.floor_by ?? c.walls_by, laid = (c.kind === 'grade' || c.kind === 'paving') && c.surface;
      const old = typeof c.id === 'string' ? REPLACED[c.id] : undefined;
      return { ...c, polygon: L(c.polygon), path: L(c.path), y: Y(c.y ?? c.floor_y), from: Y(c.from), to: Y(c.to), open: Array.isArray(c.open) ? c.open.map(L) : undefined,
        build: c.build ?? (laid ? 'engine' : typeof by === 'string' ? undefined : 'model'), drop: old ? [...ids(c.drop), old] : c.drop };
    });
    out.push({ ...e, extra: { ground } });
  }
  return out;
}

const RESTORED: Record<string, [number, number, number, number, number]> = { 'ugrad-court': [-34, 286, 18, 338, 6.5] };

export function restoreHeroGrade(t: TerrainGrid, cutIds: Iterable<string | undefined>) {
  for (const id of cutIds) {
    const rim = id === undefined ? undefined : RESTORED[id];
    if (!rim) continue;
    const [x0, z0, x1, z1, y] = rim;
    for (let r = Math.max(0, Math.ceil((z0 - t.minZ) / t.cell)); r < t.rows && t.minZ + r * t.cell <= z1; r++)
      for (let c = Math.max(0, Math.ceil((x0 - t.minX) / t.cell)); c < t.cols && t.minX + c * t.cell <= x1; c++) {
        const i = r * t.cols + c;
        if (t.heights[i] < y) t.heights[i] = y;
      }
  }
}
