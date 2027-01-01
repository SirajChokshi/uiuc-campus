import type { Area, Bounds, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';

interface PoolSpec { polygon: XZ[] }

const MEASURED: Record<string, PoolSpec[]> = {
  'arc-pool-court': [{ polygon: [[-55.25, -41.6], [-55.7, -41.44], [-55.95, -40.9], [-55.8, -27.63], [-55.43, -27.08], [-48.35, -27.09], [-46.79, -28.5], [-24.51, -28.74], [-21.9, -21.44], [-21.61, -21.08], [-11.36, -21.08], [-10.76, -21.58], [-10.79, -27.18], [-9.27, -28.75], [-9.12, -29.12], [-9.25, -41.47], [-9.63, -42.02]] }],
};

type Obj = Record<string, unknown>;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined);

export function fillModelPools(ctx: Ctx) {
  const w = ctx.services.world, pools: (Bounds & { poly: Polygon })[] = [], areas: Area[] = [];
  for (const c of w?.cuts?.list ?? []) {
    const h = c.owner ? obj(ctx.assets?.get?.(c.owner)?.extra?.hero) : undefined, o = h?.origin;
    if (!h || !Array.isArray(o) || o.length < 3 || !o.slice(0, 3).every(num)) continue;
    const [ox, , oz] = o as number[];
    const own = [h.ground].flat().map(obj).find((g) => g?.id === c.id)?.pools;
    const list: unknown[] = Array.isArray(own) ? own : Object.hasOwn(MEASURED, c.id) ? MEASURED[c.id] : [];
    for (const v of list) {
      const p = obj(v)?.polygon;
      if (!Array.isArray(p)) continue;
      const ring = p.filter((q): q is XZ => Array.isArray(q) && num(q[0]) && num(q[1])).map(([x, z]): XZ => [x + ox, z + oz]);
      if (ring.length < 3) continue;
      pools.push({ poly: [ring], ...boundsOf(ring) });
      areas.push({ id: `model-pool:${c.id}:${areas.length}`, kind: 'water', polygon: [ring], tags: { water: 'swimming_pool' } });
    }
  }
  if (!pools.length) return;
  ctx.data.areas = [...(ctx.data.areas ?? []), ...areas];
  const dry = w.surfaceAt;
  w.surfaceAt = (x, z, y) => {
    for (let i = 0; i < pools.length; i++) {
      const p = pools[i];
      if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && inPolygon(p.poly, x, z)) return 'water';
    }
    return dry(x, z, y);
  };
}
