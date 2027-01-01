import type { DataHashes } from '../../../../core/data-cache.ts';
import { patientFetch } from '../../../../core/net.ts';
import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../heroes/api.ts';
import type {} from '../../../landmarks/api.ts';
import type {} from '../../../nature/api.ts';
import type { Model } from '../../model.ts';
import { DIR, FILE, NAME, fresh, heroKey, landmarkKey, type Baked } from './baked.ts';

declare const __DATA_HASHES__: DataHashes | null;
let pending: Promise<Baked | undefined> | undefined;

async function load(ctx: Ctx): Promise<Baked | undefined> {
  if (ctx.data.manifest.fixture || ctx.config.params.has('raw')) return undefined;
  const table = typeof __DATA_HASHES__ === 'undefined' ? null : __DATA_HASHES__;
  if (table && !table[DIR]?.[NAME]) return undefined;
  try {
    const r = await patientFetch(ctx.asset(FILE));
    return r.ok && !r.headers.get('content-type')?.includes('html') ? ((await r.json()) as Baked) : undefined;
  } catch { return undefined; }
}

export function fetchAprons(ctx: Ctx) { pending = load(ctx); }

export async function applyAprons(ctx: Ctx, M: Model) {
  const b = await pending;
  pending = undefined;
  if (!b || !M.kerbs) return;
  const heroes = ctx.services.heroes?.list ?? [], marks = ctx.services.landmarks;
  const live = new Set(heroes.map((h) => h.id)), covered = new Set(heroes.map((h) => h.landmark));
  const tiles = fresh(b, (id) => {
    if (id.startsWith('landmark:')) {
      const k = id.slice(9), o = !covered.has(k) && marks?.get(k) ? marks.origin?.(k) : undefined;
      return o ? landmarkKey(o) : undefined;
    }
    const e = live.has(id) ? ctx.assets.get(id) : undefined;
    return e ? heroKey(e) : undefined;
  }, (x, z) => M.t.at(x, z));
  if (!tiles.length) return;
  M.fitAprons(tiles);
  ctx.services.nature?.keepLawnOff?.(M.kerbs.aprons!.cover, 'curb-aprons');
}
