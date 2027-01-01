import { patientFetch } from '../../../core/net.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Model } from '../model.ts';
import { dropStalls } from '../terrainfix/bakes/unparked.ts';
import type { Baked, Move } from './apply.ts';
import { Lanes } from './lanes.ts';

declare const __PATHCLEAR__: string | undefined;

export async function loadBaked(ctx: Ctx): Promise<Baked | undefined> {
  const stamp = typeof __PATHCLEAR__ === 'string' ? __PATHCLEAR__ : '';
  if (!stamp || ctx.data.manifest.fixture || ctx.config.params.has('raw')) return undefined;
  try {
    const r = await patientFetch(ctx.asset('modules/world/placement/pathclear.json'));
    if (!r.ok) throw new Error(String(r.status));
    const b = (await r.json()) as Baked;
    if (b.stamp !== stamp) throw new Error('baked for another build');
    return b;
  } catch (e) { console.warn('[world] path clearance unavailable', e); return undefined; }
}

export function clearPaths(ctx: Ctx, M: Model, lib: { clear(M: Model, moves: readonly Move[]): number }, b: Baked | undefined) {
  if (!b) return;
  const k = b.quality[ctx.config.quality] ?? 0, moves = b.moves[k] ?? [], n = lib.clear(M, moves);
  dropStalls(M, b.stalls?.[k] ?? []);
  if (ctx.services.world) ctx.services.world.walkways = new Lanes(b.lanes);
  console.info(`[world] path clearance: ${n} of ${moves.length} moves`);
}
