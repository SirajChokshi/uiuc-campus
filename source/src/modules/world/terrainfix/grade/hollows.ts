
import type { AssetEntry } from '../../../../core/assets.ts';
import type { TerrainGrid, WorldData } from '../../../../core/data.ts';
import { MORE } from './more.ts';
import { HOLLOWS } from './table.ts';

export interface Hollow {
  name: string;
  buildings: string[];
  nodes: [number, number, number, number][];
  eased?: Hollow;
}

const filled = new WeakSet<TerrainGrid>();
export const wasFilled = (t: TerrainGrid) => filled.has(t);

const obj = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : undefined);

export function authoredBy(data: Pick<WorldData, 'homes'>, entries: Iterable<AssetEntry> = []) {
  const ids = new Set<string>();
  const take = (v: unknown) => { for (const id of [v].flat()) if (typeof id === 'string' && id) ids.add(id); };
  for (const h of data.homes ?? []) take(h?.buildingId);
  for (const e of entries) {
    if (e?.category === 'heroes') { const hero = obj(e.extra?.hero); take(hero?.buildings); take(obj(hero?.inset)?.building); }
    else if (e?.category === 'interiors') { const inside = obj(e.extra?.interior); take(inside?.buildingId); take(inside?.alsoBuildings); }
    else if (e?.category === 'homes') take(e.extra?.buildingId);
  }
  return ids;
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const spot = (v: unknown): v is number[] => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every(num);

function spares(inside: Record<string, unknown>, nodes: Hollow['nodes'], cell: number) {
  const o = inside.origin, levels = list(inside.levels).map(obj), exits = list(inside.exits).map(obj);
  if (!spot(o) || o.length !== 3 || !num(inside.lift) || !levels.length || list(inside.hollows).length || list(inside.skywells).length) return false;
  const top = o[1] + inside.lift;
  if (levels.some((l) => !l || !num(l.y) || l.y < 0 || l.sunken === true)) return false;
  let floor = top + Math.min(...levels.map((l) => l!.y as number));
  for (const r of list(inside.rooms).map(obj)) for (const y of [r?.y, obj(r?.spot)?.y]) if (num(y)) floor = Math.min(floor, top + y);
  if (nodes.some((n) => n[3] > floor)) return false;
  const doors: unknown[] = [];
  for (const x of exits) {
    if (!x || !spot(x.at)) return false;
    doors.push(x.at, x.replaces, Array.isArray(x.outside) ? x.outside : obj(x.outside)?.at, ...list(x.alsoDoors));
  }
  return !doors.some((d) => spot(d) && nodes.some(([x, z]) => Math.abs(o[0] + d[0] - x) < cell + 4 && Math.abs(o[2] + d[d.length - 1] - z) < cell + 4));
}

export function guard(data: Pick<WorldData, 'homes'>, entries: Iterable<AssetEntry> = [], cell = 16) {
  const fixed = authoredBy(data), insides = new Map<string, Record<string, unknown>[]>();
  for (const e of entries) {
    const inside = e?.category === 'interiors' ? obj(e.extra?.interior) : undefined;
    if (inside) for (const id of authoredBy({ homes: [] }, [e])) insides.set(id, [...(insides.get(id) ?? []), inside]);
    else if (e?.category === 'heroes' || e?.category === 'homes') for (const id of authoredBy({ homes: [] }, [e])) fixed.add(id);
  }
  return ({ buildings, nodes }: Hollow) => !buildings.some((id) => fixed.has(id) || insides.get(id)?.some((s) => !spares(s, nodes, cell)));
}

export function fillHollows(data: WorldData, entries: Iterable<AssetEntry> | undefined, params: URLSearchParams, fills: readonly Hollow[] = [...HOLLOWS, ...MORE]) {
  const t = data.terrain;
  if (!fills.length || !t?.heights || data.manifest?.fixture || params.has('raw')) return;
  const clear = guard(data, entries ?? [], t.cell);
  for (const fill of fills.flatMap((f) => (f.eased ? [f, f.eased] : [f]))) {
    if (!clear(fill)) continue;
    const { nodes } = fill;
    const at = nodes.map(([x, z]) => {
      const c = (x - t.minX) / t.cell, r = (z - t.minZ) / t.cell;
      return Number.isInteger(c) && Number.isInteger(r) && c >= 0 && r >= 0 && c < t.cols && r < t.rows ? r * t.cols + c : -1;
    });
    if (nodes.some((n, k) => at[k] < 0 || Math.abs(t.heights[at[k]] - n[2]) > 0.05)) continue;
    nodes.forEach((n, k) => { t.heights[at[k]] = n[3]; });
    filled.add(t);
  }
}
