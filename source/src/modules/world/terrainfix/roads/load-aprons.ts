import type { AssetEntry } from '../../../../core/assets.ts';
import type { DataHashes } from '../../../../core/data-cache.ts';
import { patientFetch } from '../../../../core/net.ts';
import type { Ctx } from '../../../../core/types.ts';
import { DIR, FILE, NAME, freshAprons, type Apron, type Baked } from './aprons.ts';

declare const __DATA_HASHES__: DataHashes | null;

export async function loadAprons(ctx: Ctx, heroes: readonly AssetEntry[], known: (building: string) => boolean): Promise<Apron[] | undefined> {
  if (!heroes.length || ctx.data.manifest.fixture || ctx.config.params.has('raw')) return undefined;
  const table = typeof __DATA_HASHES__ === 'undefined' ? null : __DATA_HASHES__;
  if (table && !table[DIR]?.[NAME]) return undefined;
  try {
    const r = await patientFetch(ctx.asset(FILE));
    if (!r.ok || r.headers.get('content-type')?.includes('html')) return undefined;
    const list = freshAprons((await r.json()) as Baked, heroes, known);
    return list.length ? list : undefined;
  } catch { return undefined; }
}
