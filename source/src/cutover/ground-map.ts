import type { WorldData } from '../core/data.ts';
import type { Geo } from '../core/geo.ts';
import type { Walkways } from '../modules/world/api.ts';

interface Entry { id: string }
export interface MapEdits {
  lists: Record<string, { drop: string[]; put: Entry[]; add: Entry[] }>;
  heights: number[];
}
export type RackPlaces = [id: string, x: number, z: number, shape: number, bikes: number[], mopeds?: number[]];

export function editMap(data: WorldData, geo: Geo, { lists, heights }: MapEdits) {
  const d = data as unknown as Record<string, Entry[] | undefined>;
  for (const [k, { drop, put, add }] of Object.entries(lists)) {
    const gone = new Set(drop), now = new Map(put.map((o) => [o.id, o]));
    if (k === 'roads') geo.dropRoads(gone);
    const list = d[k] ?? [];
    for (const o of list) { const e = o && now.get(o.id); if (e) Object.assign(o, e); }
    if ((gone.size && k !== 'roads') || add.length) {
      const have = new Set(list.map((o) => o?.id));
      d[k] = [...list.filter((o) => !gone.has(o?.id)), ...add.filter((o) => !have.has(o.id))];
    }
  }
  for (let i = 0; i < heights.length; i += 2) data.terrain.heights[heights[i]] = heights[i + 1];
}

export function holdRacks(w: Walkways | undefined, list: RackPlaces[]) {
  if (!w) return;
  const held = new Map(list.map((fit) => [fit[0], { fit, rows: [], found: [] }]));
  (w as Walkways & { racks?: unknown }).racks = { baked: new Map(list.map((f) => [f[0], f])), held };
}
