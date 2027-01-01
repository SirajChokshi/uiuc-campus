import type { DataHashes } from '../../../../core/data-cache.ts';
import { patientFetch } from '../../../../core/net.ts';
import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../heroes/api.ts';
import type {} from '../../../landmarks/api.ts';
import type { Model } from '../../model.ts';
import { pressesOf } from './press.ts';
import { freshSkirts } from './seams-walls-baked.ts';
import { DIR, FILE, NAME, fresh, heroKey, landmarkKey, type Baked } from './baked.ts';

declare const __DATA_HASHES__: DataHashes | null;

export async function loadFit(ctx: Ctx): Promise<Baked | undefined> {
  if (ctx.data.manifest.fixture || ctx.config.params.has('raw')) return undefined;
  const table = typeof __DATA_HASHES__ === 'undefined' ? null : __DATA_HASHES__;
  if (table && !table[DIR]?.[NAME]) return undefined;
  try {
    const r = await patientFetch(ctx.asset(FILE));
    return r.ok && !r.headers.get('content-type')?.includes('html') ? ((await r.json()) as Baked) : undefined;
  } catch { return undefined; }
}

export function applyFit(ctx: Ctx, M: Model, b: Baked | undefined) {
  if (!b) return;
  const heroes = ctx.services.heroes?.list ?? [], marks = ctx.services.landmarks;
  const live = new Set(heroes.map((h) => h.id)), covered = new Set(heroes.map((h) => h.landmark));
  const keyOf = (id: string) => {
    if (id.startsWith('landmark:')) {
      const k = id.slice(9), o = !covered.has(k) && marks?.get(k) ? marks.origin?.(k) : undefined;
      return o ? landmarkKey(o) : undefined;
    }
    const e = live.has(id) ? ctx.assets.get(id) : undefined;
    return e ? heroKey(e) : undefined;
  }, grade = (x: number, z: number) => M.t.at(x, z);
  const press = fresh(b, keyOf, grade), skirts = freshSkirts(b, keyOf, grade);
  if (skirts.length) M.input.skirts = skirts;
  if (press.length) {
    M.input.press = press;
    const P = pressesOf(M.input)!;
    if (ctx.services.world) ctx.services.world.sunk = (x, z) => P.drop(x, z);
  }
  console.info(`[world] herofit: ${press.length} patches under exteriors`);
}
