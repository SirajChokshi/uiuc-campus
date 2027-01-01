import type { DataHashes } from '../../../../core/data-cache.ts';
import { patientFetch } from '../../../../core/net.ts';
import type { Ctx } from '../../../../core/types.ts';
import { SEATS, type Seats } from './baked.ts';

declare const __DATA_HASHES__: DataHashes | null;
declare const __PATHCLEAR__: string | undefined;

export async function loadSeats(ctx: Ctx): Promise<Seats | undefined> {
  const { quality, params, seed } = ctx.config;
  if (quality === 'low' || seed !== 1 || ctx.data.manifest.fixture || params.has('raw') || params.has('infra')) return undefined;
  const table = typeof __DATA_HASHES__ === 'undefined' ? null : __DATA_HASHES__, cut = SEATS.lastIndexOf('/');
  if (table ? !table[SEATS.slice(0, cut)]?.[SEATS.slice(cut + 1)] : !(typeof __PATHCLEAR__ === 'string' && __PATHCLEAR__)) return undefined;
  try {
    const r = await patientFetch(ctx.asset(SEATS));
    return r.ok ? ((await r.json()) as Seats) : undefined;
  } catch { return undefined; }
}
