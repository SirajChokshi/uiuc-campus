
import type { Road, TerrainGrid, WorldData, XZ } from '../../../../core/data.ts';
import { POOLS, RAMPS } from './table.ts';

export interface PoolPlan {
  id: string;
  was?: number;
  water?: XZ[];
  ground?: [number, number, number, number][];
  cabanas?: string[];
}
export interface RampPlan { id: string;   foot: XZ }

export const RAMP_W = 3;
export const RAMP_TAG = 'basin_ramp';

const levelled = new WeakSet<TerrainGrid>();
export const wasLevelled = (t: TerrainGrid) => levelled.has(t);

const nodeAt = (t: TerrainGrid, x: number, z: number) => {
  const c = (x - t.minX) / t.cell, r = (z - t.minZ) / t.cell;
  return Number.isInteger(c) && Number.isInteger(r) && c >= 0 && r >= 0 && c < t.cols && r < t.rows ? r * t.cols + c : -1;
};

export function asRamp(r: Road): Road {
  const inferred = (r.tags?.inferred ?? '').split(',').filter((k) => k && k !== 'width' && k !== 'lanes').join(',');
  const tags: Record<string, string> = { ...r.tags, service: 'driveway', access: 'private', [RAMP_TAG]: 'yes' };
  if (inferred) tags.inferred = inferred; else delete tags.inferred;
  return { ...r, width: RAMP_W, lanes: 1, sidewalk: 'none', surface: 'concrete', tags };
}

export function fitWaterSites(data: WorldData, _entries?: unknown, params?: URLSearchParams, pools: readonly PoolPlan[] = POOLS, ramps: readonly RampPlan[] = RAMPS) {
  const t = data.terrain;
  if (!t?.heights || data.manifest?.fixture || params?.has('raw')) return;
  for (const p of pools) {
    if (p.water && data.areas?.some((a) => a?.id === p.id && a.polygon?.length === 1 && a.polygon[0].length === p.was)) data.areas = data.areas.map((a) => (a?.id === p.id ? { ...a, polygon: [p.water!] } : a));
    if (!p.ground?.length) continue;
    const at = p.ground.map(([x, z]) => nodeAt(t, x, z));
    if (p.ground.some((n, k) => at[k] < 0 || Math.abs(t.heights[at[k]] - n[2]) > 0.3)) continue;
    p.ground.forEach((n, k) => { t.heights[at[k]] = n[3]; });
    levelled.add(t);
    const top = p.ground[0][3];
    for (const b of data.buildings ?? []) if (p.cabanas?.includes(b.id)) b.baseY = Math.round(top * 100) / 100;
  }
  if (data.roads && ramps.length) {
    const ids = new Map(ramps.map((r) => [r.id, r]));
    data.roads = data.roads.map((r) => {
      const q = ids.get(r?.id);
      if (!q || r.surface || !r.points?.length) return r;
      return [r.points[0], r.points[r.points.length - 1]].some((e) => Math.hypot(e[0] - q.foot[0], e[1] - q.foot[1]) < 2) ? asRamp(r) : r;
    });
  }
}
